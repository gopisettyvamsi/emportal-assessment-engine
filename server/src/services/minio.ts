import { Client } from 'minio'

const client = new Client({
  endPoint:        process.env.MINIO_ENDPOINT  ?? 'localhost',
  port:            Number(process.env.MINIO_PORT ?? 9000),
  useSSL:          false,
  accessKey:       process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
  secretKey:       process.env.MINIO_SECRET_KEY ?? 'minioadmin123',
})

const BUCKET = process.env.MINIO_BUCKET ?? 'assessment-media'

async function ensureBucket() {
  const exists = await client.bucketExists(BUCKET)
  if (!exists) await client.makeBucket(BUCKET)
}

ensureBucket().catch(console.error)

export async function uploadSnapshot(buffer: Buffer, filename: string): Promise<string> {
  await client.putObject(BUCKET, filename, buffer, buffer.length, { 'Content-Type': 'image/jpeg' })
  return `${process.env.MINIO_ENDPOINT}:${process.env.MINIO_PORT ?? 9000}/${BUCKET}/${filename}`
}
