import { randomUUID } from "crypto";
import { auth } from "@clerk/nextjs/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FILLER_IMAGE_TYPES, getCurrentAccount, isScreenCloudAccount } from "@/lib/screencloud";

const s3 = new S3Client({
  region: process.env.AWS_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

// Presigned upload for a ScreenCloud screen's filler image (shown by the app
// when there's no ad). Every upload gets a new key, so a replaced filler is a
// new URL and a new media-cache entry; never overwrite an existing key.
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await getCurrentAccount();
  if (!account) {
    return Response.json({ error: "Account not found" }, { status: 404 });
  }
  if (!isScreenCloudAccount(account)) {
    return Response.json({ error: "Only for ScreenCloud accounts" }, { status: 403 });
  }

  const { contentType } = await req.json().catch(() => ({}));
  if (!FILLER_IMAGE_TYPES.includes(contentType)) {
    return Response.json({ error: "Use a JPG, PNG or WebP image" }, { status: 400 });
  }

  const key = `asds/screencloud-filler/${account._id.toString()}/${Date.now()}-${randomUUID().slice(0, 8)}${EXTENSIONS[contentType]}`;
  const command = new PutObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET!,
    Key: key,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
  const s3Url = `https://${process.env.AWS_S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

  return Response.json({ uploadUrl, s3Url });
}
