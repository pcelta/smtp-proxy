export interface ProcessedEmail {
  rawMessage: Buffer;
  originalSize: number;
  processedSize: number;
  attachmentsOffloaded: number;
  linkedAttachments: LinkedAttachment[];
}

export interface LinkedAttachment {
  originalFilename: string;
  s3Key: string;
  downloadUrl: string;
  size: number;
  contentType: string;
}
