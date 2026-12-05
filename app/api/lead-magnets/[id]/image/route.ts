import { issueSignedToken } from '@vercel/blob';
import { handleUploadPresigned } from '@vercel/blob/client';
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentDashboardBase } from '@/lib/auth';
import { parsePresignedUploadBody } from '@/lib/blob-upload-request';
import { landingImageLayoutSchema } from '@/lib/landing-image-layout';
import { createLeadMagnetDisplayImage, needsDisplayImageConversion } from '@/lib/lead-magnet-display-image';
import { log } from '@/lib/logger';
import {
  enforceRateLimits,
  rateLimitResponse,
  RateLimitError,
  requestIp,
} from '@/lib/rate-limit';
import {
  findLeadMagnetForAccount,
  updateLeadMagnetImageUrl,
} from '@/lib/platform-store';
import { MAX_MAGNET_IMAGE_BYTES } from '@/lib/upload';
import { invalidatePublishedLeadMagnetCache } from '@/lib/public-lead-magnet-cache';

const ROUTE = '/api/lead-magnets/[id]/image';

const idSchema = z.string().uuid();
const allowedContentTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const recordImageSchema = z.object({
  imageUrl: z.string().url(),
  imageLayout: landingImageLayoutSchema.optional(),
}).strict();

class UploadRouteError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'UploadRouteError';
    this.status = status;
  }
}

function parseTokenPayload(value: string | null | undefined) {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as { accountId?: unknown; leadMagnetId?: unknown };
    if (typeof parsed.accountId !== 'string' || typeof parsed.leadMagnetId !== 'string') {
      return null;
    }
    return { accountId: parsed.accountId, leadMagnetId: parsed.leadMagnetId };
  } catch {
    return null;
  }
}

function isAllowedBlobUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

function isAccountLeadMagnetImageBlobUrl(
  value: string,
  accountId: string,
  leadMagnetId: string
) {
  if (!isAllowedBlobUrl(value)) return false;

  try {
    const pathname = decodeURIComponent(new URL(value).pathname).replace(/^\//, '');
    return pathname.startsWith(`lead-magnets/${accountId}/${leadMagnetId}/`);
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const start = Date.now();
  const { id: rawId } = await params;
  const idParse = idSchema.safeParse(rawId);
  if (!idParse.success) {
    return NextResponse.json({ error: 'Invalid page id' }, { status: 400 });
  }
  const leadMagnetId = idParse.data;

  const body = parsePresignedUploadBody(await request.json().catch(() => null));
  if (!body) {
    return NextResponse.json({ error: 'Invalid upload request' }, { status: 400 });
  }

  try {
    const response = await handleUploadPresigned({
      body,
      request,
      webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
      getSignedToken: async (pathname) => {
        const payload = await getCurrentDashboardBase();
        if (!payload) {
          throw new UploadRouteError('Not authenticated', 401);
        }

        await enforceRateLimits([
          {
            identifier: payload.user.id,
            limit: 30,
            scope: 'upload:magnet-image:user',
            windowSeconds: 60 * 60,
          },
          {
            identifier: requestIp(request),
            limit: 90,
            scope: 'upload:magnet-image:ip',
            windowSeconds: 60 * 60,
          },
        ]);

        const leadMagnet = await findLeadMagnetForAccount(payload.account.id, leadMagnetId);
        if (!leadMagnet) {
          throw new UploadRouteError('Lead magnet not found', 404);
        }

        const expectedPrefix = `lead-magnets/${payload.account.id}/${leadMagnetId}/`;
        if (!pathname.startsWith(expectedPrefix)) {
          throw new UploadRouteError('Invalid upload path', 400);
        }

        return {
          token: await issueSignedToken({
            allowedContentTypes,
            maximumSizeInBytes: MAX_MAGNET_IMAGE_BYTES,
            operations: ['put'],
            pathname,
            storeId: process.env.BLOB_STORE_ID || process.env.VERCEL_BLOB_STORE_ID,
          }),
          urlOptions: {
            addRandomSuffix: true,
            cacheControlMaxAge: 60 * 60 * 24 * 365,
            tokenPayload: JSON.stringify({
              accountId: payload.account.id,
              leadMagnetId,
            }),
          },
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const parsed = parseTokenPayload(tokenPayload);
        if (!parsed) {
          throw new UploadRouteError('Invalid upload callback', 400);
        }
        if (!isAllowedBlobUrl(blob.url)) {
          throw new UploadRouteError('Invalid uploaded image URL', 400);
        }
        if (blob.contentType && !allowedContentTypes.includes(blob.contentType)) {
          throw new UploadRouteError('Invalid uploaded image type', 400);
        }

        log.info('Lead magnet image uploaded', {
          route: ROUTE,
          method: 'POST',
          status: 200,
          accountId: parsed.accountId,
          durationMs: Date.now() - start,
          extra: { leadMagnetId: parsed.leadMagnetId },
        });
      },
    });

    return NextResponse.json(response);
  } catch (err) {
    if (err instanceof RateLimitError) return rateLimitResponse(err);

    const missingBlobStore =
      err instanceof Error &&
      (err.message.includes('No blob credentials found') ||
        err.message.includes('no storeId was found') ||
        err.message.includes('BLOB_STORE_ID'));
    const missingWebhookKey =
      err instanceof Error && err.message.includes('Missing webhook public key');
    const status = err instanceof UploadRouteError ? err.status : 500;
    const message = err instanceof UploadRouteError
      ? err.message
      : missingBlobStore
        ? 'Image storage is not available on this deployment yet. Try again after the next deploy, or contact support.'
        : missingWebhookKey
          ? 'Image storage is not available on this deployment yet. Try again after the next deploy, or contact support.'
          : 'Image could not be uploaded';

    log.warn('Lead magnet image upload failed', {
      route: ROUTE,
      method: 'POST',
      status,
      durationMs: Date.now() - start,
      extra: { leadMagnetId, error: err },
    });

    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const start = Date.now();
  const { id: rawId } = await params;
  const idParse = idSchema.safeParse(rawId);
  if (!idParse.success) {
    return NextResponse.json({ error: 'Invalid page id' }, { status: 400 });
  }
  const leadMagnetId = idParse.data;

  try {
    const payload = await getCurrentDashboardBase();
    if (!payload) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    await enforceRateLimits([
      {
        identifier: payload.user.id,
        limit: 30,
        scope: 'upload:magnet-image-finalise:user',
        windowSeconds: 60 * 60,
      },
      {
        identifier: requestIp(request),
        limit: 90,
        scope: 'upload:magnet-image-finalise:ip',
        windowSeconds: 60 * 60,
      },
    ]);

    const body = await request.json().catch(() => null);
    const parsed = recordImageSchema.safeParse(body);
    if (
      !parsed.success ||
      !isAccountLeadMagnetImageBlobUrl(
        parsed.data.imageUrl,
        payload.account.id,
        leadMagnetId
      )
    ) {
      return NextResponse.json({ error: 'Invalid uploaded image URL' }, { status: 400 });
    }

    const leadMagnet = await findLeadMagnetForAccount(payload.account.id, leadMagnetId);
    if (!leadMagnet) {
      return NextResponse.json({ error: 'Lead magnet not found' }, { status: 404 });
    }

    // Attach the original first so a display-image optimization can never make
    // an otherwise successful upload fail. The original remains the fallback
    // until the smaller rendition has been created and recorded successfully.
    const updated = await updateLeadMagnetImageUrl(
      payload.account.id,
      leadMagnetId,
      parsed.data.imageUrl,
      { imageLayout: parsed.data.imageLayout }
    );

    if (!updated) {
      return NextResponse.json({ error: 'Lead magnet not found' }, { status: 404 });
    }
    invalidatePublishedLeadMagnetCache();

    after(async () => {
      if (!needsDisplayImageConversion(parsed.data.imageUrl)) return;
      try {
        const displayImageUrl = await createLeadMagnetDisplayImage({
          accountId: payload.account.id,
          leadMagnetId,
          sourceUrl: parsed.data.imageUrl,
        });
        await updateLeadMagnetImageUrl(payload.account.id, leadMagnetId, displayImageUrl, { expectedImageUrl: parsed.data.imageUrl });
        invalidatePublishedLeadMagnetCache();
      } catch (optimizationError) {
        log.warn('Lead magnet display image optimization failed', {
          route: ROUTE,
          method: 'PUT',
          status: 200,
          userId: payload.user.id,
          accountId: payload.account.id,
          extra: { leadMagnetId, error: optimizationError },
        });
      }
    });

    log.info('Lead magnet image recorded', {
      route: ROUTE,
      method: 'PUT',
      status: 200,
      userId: payload.user.id,
      accountId: payload.account.id,
      durationMs: Date.now() - start,
      extra: { leadMagnetId },
    });

    return NextResponse.json({ leadMagnet: updated });
  } catch (err) {
    if (err instanceof RateLimitError) return rateLimitResponse(err);

    log.warn('Lead magnet image record failed', {
      route: ROUTE,
      method: 'PUT',
      status: 500,
      durationMs: Date.now() - start,
      extra: { leadMagnetId, error: err },
    });

    return NextResponse.json({ error: 'Image uploaded, but could not be attached to this page.' }, { status: 500 });
  }
}
