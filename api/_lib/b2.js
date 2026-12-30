import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  CopyObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let cachedClient;

export function getB2Config() {
  const endpoint = String(process.env.B2_MEDIA_ENDPOINT || "").trim().replace(/\/$/, "");
  const keyId = String(process.env.B2_MEDIA_KEY_ID || "").trim();
  const applicationKey = String(process.env.B2_MEDIA_APPLICATION_KEY || "").trim();
  const bucket = String(process.env.B2_MEDIA_BUCKET || "").trim();
  if (!endpoint || !keyId || !applicationKey || !bucket) {
    throw new Error("Backblaze B2 is not fully configured for VisionHR media.");
  }

  let region = "";
  try {
    const host = new URL(endpoint).hostname;
    const match = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
    region = match?.[1] || "";
  } catch {}
  if (!region) throw new Error("The Backblaze B2 endpoint is invalid.");

  return { endpoint, region, bucket };
}

export function getB2Client() {
  if (cachedClient) return cachedClient;
  const config = getB2Config();
  cachedClient = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.B2_MEDIA_KEY_ID,
      secretAccessKey: process.env.B2_MEDIA_APPLICATION_KEY
    },
    maxAttempts: 3
  });
  return cachedClient;
}

export async function readB2Json(key) {
  const { bucket } = getB2Config();
  try {
    const response = await getB2Client().send(new GetObjectCommand({
      Bucket: bucket,
      Key: key
    }));
    const raw = response.Body ? await response.Body.transformToString() : "";
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    if (error?.name === "NoSuchKey" || error?.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

export async function writeB2Json(key, value) {
  const { bucket } = getB2Config();
  await getB2Client().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: JSON.stringify(value),
    ContentType: "application/json; charset=utf-8",
    CacheControl: "no-store"
  }));
}

export async function deleteB2Object(key) {
  const { bucket } = getB2Config();
  await getB2Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function listB2Json(prefix) {
  const { bucket } = getB2Config();
  const keys = [];
  let continuationToken;
  do {
    const page = await getB2Client().send(new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      ContinuationToken: continuationToken,
      MaxKeys: 1000
    }));
    for (const item of page.Contents || []) {
      if (item.Key && item.Key.endsWith(".json")) keys.push(item.Key);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  const values = [];
  for (let offset = 0; offset < keys.length; offset += 25) {
    const batch = await Promise.all(keys.slice(offset, offset + 25).map(async key => {
      const value = await readB2Json(key);
      return value ? { ...value, _object_key: key } : null;
    }));
    values.push(...batch.filter(Boolean));
  }
  return values;
}

export async function createB2UploadUrl(key, contentType, expiresIn = 600) {
  const { bucket } = getB2Config();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType
  });
  return getSignedUrl(getB2Client(), command, { expiresIn });
}

export async function createB2DownloadUrl(key, expiresIn = 3600) {
  const { bucket } = getB2Config();
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(getB2Client(), command, { expiresIn });
}

export async function headB2Object(key) {
  const { bucket } = getB2Config();
  return getB2Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
}


export async function listB2Objects(prefix) {
  const { bucket } = getB2Config();
  const objects = [];
  let continuationToken;
  do {
    const page = await getB2Client().send(new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      ContinuationToken: continuationToken,
      MaxKeys: 1000
    }));
    for (const item of page.Contents || []) {
      if (item.Key) objects.push({
        key: item.Key,
        size: Number(item.Size || 0),
        last_modified: item.LastModified ? item.LastModified.toISOString() : null
      });
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return objects;
}

export async function writeB2Buffer(key, buffer, contentType = "application/octet-stream", contentEncoding) {
  const { bucket } = getB2Config();
  await getB2Client().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    ...(contentEncoding ? { ContentEncoding: contentEncoding } : {}),
    CacheControl: "no-store"
  }));
}

export async function readB2Buffer(key) {
  const { bucket } = getB2Config();
  const response = await getB2Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return response.Body ? Buffer.from(await response.Body.transformToByteArray()) : Buffer.alloc(0);
}

export async function copyB2Object(sourceKey, destinationKey) {
  const { bucket } = getB2Config();
  const copySource = "/" + bucket + "/" + sourceKey.split("/").map(encodeURIComponent).join("/");
  await getB2Client().send(new CopyObjectCommand({
    Bucket: bucket,
    Key: destinationKey,
    CopySource: copySource,
    MetadataDirective: "COPY"
  }));
}
