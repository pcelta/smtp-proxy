import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3AttachmentConfig } from '../config/config';
import { logger } from '../utils/logger';
import { randomBytes } from 'crypto';
import { Attachment } from 'mailparser';
import { LinkedAttachment } from '../dtos/MailDto';

export class S3AttachmentService {
  public config: S3AttachmentConfig;
  private s3Client: S3Client;

  constructor(config: S3AttachmentConfig) {
    this.config = config;
    this.s3Client = new S3Client({
      region: config.region,
      endpoint: config.endpoint, // For MinIO or custom endpoints
      forcePathStyle: config.forcePathStyle, // Required for MinIO
    });

    logger.info('S3AttachmentService initialized', {
      bucket: config.bucket,
      region: config.region,
      endpoint: config.endpoint || 'AWS S3',
      forcePathStyle: config.forcePathStyle,
      pathPrefix: config.pathPrefix,
    });
  }

  public async uploadMany(attachments: Attachment[]): Promise<LinkedAttachment[]> {
    const uploadedList: LinkedAttachment[] = [];
    for (const attachment of attachments) {
      const uploaded = await this.upload(
        attachment.filename || 'attachment',
        attachment.content,
        attachment.contentType
      );
      uploadedList.push(uploaded);
    }

    return uploadedList;
  }

  public async upload(
    filename: string,
    content: Buffer,
    contentType: string
  ): Promise<LinkedAttachment> {
    try {
      const key = this.generateS3Key(filename);
      const command = new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: content,
        ContentType: contentType,
        ContentDisposition: `attachment; filename="${filename}"`,
        Metadata: {
          originalFilename: filename,
          uploadedAt: new Date().toISOString(),
        },
      });

      await this.s3Client.send(command);

      logger.info('Attachment uploaded to S3', {
        filename,
        s3Key: key,
        size: content.length,
        contentType,
      });

      const downloadUrl = await this.generatePresignedUrl(key);

      return {
        originalFilename: filename,
        s3Key: key,
        downloadUrl,
        size: content.length,
        contentType,
      };
    } catch (error) {
      logger.error('Failed to upload attachment to S3', {
        filename,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  private async generatePresignedUrl(key: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
    });

    return await getSignedUrl(this.s3Client, command, {
      expiresIn: this.config.urlExpirationSeconds,
    });
  }

  private generateS3Key(filename: string): string {
    const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
    const randomId = randomBytes(8).toString('hex');
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');

    let key = `${timestamp}_${randomId}_${sanitizedFilename}`;

    if (this.config.pathPrefix) {
      key = `${this.config.pathPrefix}/${key}`;
    }

    return key;
  }
}
