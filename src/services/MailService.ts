import { simpleParser, ParsedMail, Attachment, AddressObject } from 'mailparser';
import { S3AttachmentHandler, UploadedAttachment } from './S3AttachmentHandler';
import { Mailer, EmailEnvelope, SendResult } from '../mailers/Mailer';
import { logger } from '../utils/logger';
import * as nodemailer from 'nodemailer';
import { Readable } from 'stream';

export interface ProcessedEmail {
  rawMessage: Buffer;
  originalSize: number;
  processedSize: number;
  attachmentsOffloaded: number;
  uploadedAttachments: UploadedAttachment[];
}

export class MailService {
  private mailer: Mailer;
  private s3Handler?: S3AttachmentHandler;

  constructor(mailer: Mailer, s3Handler?: S3AttachmentHandler) {
    this.mailer = mailer;
    this.s3Handler = s3Handler;
  }

  public async send(envelope: EmailEnvelope): Promise<SendResult> {
    const processedEmail = await this.processEmail(envelope.rawMessage);

    const processedEnvelope: EmailEnvelope = {
      ...envelope,
      rawMessage: processedEmail.rawMessage,
    };

    const result = await this.mailer.send(processedEnvelope);

    logger.info('Email sent successfully', {
      messageId: result.messageId,
      mailer: result.mailer,
      from: envelope.from,
      to: envelope.to,
      originalSize: processedEmail.originalSize,
      processedSize: processedEmail.processedSize,
      attachmentsOffloaded: processedEmail.attachmentsOffloaded,
    });

    return result;
  }

  private async processEmail(rawEmail: Buffer): Promise<ProcessedEmail> {
    try {
      const originalSize = rawEmail.length;

      // If S3 is not configured, return original email
      if (!this.s3Handler) {
        return {
          rawMessage: rawEmail,
          originalSize,
          processedSize: originalSize,
          attachmentsOffloaded: 0,
          uploadedAttachments: [],
        };
      }

      const parsed = await simpleParser(rawEmail);

      // Extract attachments that should be offloaded
      const attachmentsToOffload: Attachment[] = [];
      const attachmentsToKeep: Attachment[] = [];

      if (parsed.attachments && parsed.attachments.length > 0) {
        for (const attachment of parsed.attachments) {
          if (this.s3Handler.shouldOffloadAttachment(attachment.size)) {
            attachmentsToOffload.push(attachment);
          } else {
            attachmentsToKeep.push(attachment);
          }
        }
      }

      if (attachmentsToOffload.length === 0) {
        // No attachments to offload, return original email
        logger.debug('No attachments to offload', {
          totalAttachments: parsed.attachments?.length || 0,
          originalSize,
        });
        return {
          rawMessage: rawEmail,
          originalSize,
          processedSize: originalSize,
          attachmentsOffloaded: 0,
          uploadedAttachments: [],
        };
      }

      // Upload attachments to S3
      const uploadedAttachments: UploadedAttachment[] = [];
      for (const attachment of attachmentsToOffload) {
        const uploaded = await this.s3Handler.uploadAttachment(
          attachment.filename || 'attachment',
          attachment.content,
          attachment.contentType
        );
        uploadedAttachments.push(uploaded);
      }

      // Rebuild email with attachment links
      const rebuiltEmail = await this.rebuildEmail(
        parsed,
        attachmentsToKeep,
        uploadedAttachments
      );

      const processedSize = rebuiltEmail.length;

      logger.info('Email processed successfully', {
        originalSize,
        processedSize,
        sizeSaved: originalSize - processedSize,
        attachmentsOffloaded: attachmentsToOffload.length,
        attachmentsKept: attachmentsToKeep.length,
      });

      return {
        rawMessage: rebuiltEmail,
        originalSize,
        processedSize,
        attachmentsOffloaded: attachmentsToOffload.length,
        uploadedAttachments,
      };
    } catch (error) {
      logger.error('Failed to process email', {
        error: error instanceof Error ? error.message : String(error),
      });
      // If processing fails, return the original email to avoid losing data
      return {
        rawMessage: rawEmail,
        originalSize: rawEmail.length,
        processedSize: rawEmail.length,
        attachmentsOffloaded: 0,
        uploadedAttachments: [],
      };
    }
  }

  /**
   * Rebuild the email with attachment links instead of inline attachments
   */
  private async rebuildEmail(
    parsed: ParsedMail,
    attachmentsToKeep: Attachment[],
    uploadedAttachments: UploadedAttachment[]
  ): Promise<Buffer> {
    // Build attachment links section
    const attachmentLinksHtml = this.buildAttachmentLinksHtml(uploadedAttachments);
    const attachmentLinksText = this.buildAttachmentLinksText(uploadedAttachments);

    // Append attachment links to email body
    let htmlBody = parsed.html || '';
    let textBody = parsed.text || '';

    if (htmlBody) {
      // Insert before closing body tag if exists, otherwise append
      if (htmlBody.includes('</body>')) {
        htmlBody = htmlBody.replace('</body>', `${attachmentLinksHtml}</body>`);
      } else {
        htmlBody += attachmentLinksHtml;
      }
    } else if (attachmentLinksHtml) {
      htmlBody = attachmentLinksHtml;
    }

    if (textBody) {
      textBody += '\n\n' + attachmentLinksText;
    } else {
      textBody = attachmentLinksText;
    }

    // Helper to get text from address
    const getAddressText = (addr: AddressObject | AddressObject[] | undefined): string | undefined => {
      if (!addr) return undefined;
      if (Array.isArray(addr)) {
        return addr.map(a => a.text).join(', ');
      }
      return addr.text;
    };

    // Create new email using nodemailer
    const mailOptions: nodemailer.SendMailOptions = {
      from: getAddressText(parsed.from),
      to: getAddressText(parsed.to),
      cc: getAddressText(parsed.cc),
      bcc: getAddressText(parsed.bcc),
      subject: parsed.subject,
      text: textBody,
      html: htmlBody,
      replyTo: getAddressText(parsed.replyTo),
      inReplyTo: parsed.inReplyTo,
      references: parsed.references,
      attachments: attachmentsToKeep.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType,
        cid: att.cid,
      })),
    };

    // Build raw email
    const transporter = nodemailer.createTransport({ streamTransport: true });
    const info = await transporter.sendMail(mailOptions);

    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const message = info.message as Readable;
      message.on('data', (chunk: Buffer) => chunks.push(chunk));
      message.on('end', () => resolve(Buffer.concat(chunks)));
      message.on('error', reject);
    });
  }

  /**
   * Build HTML section with attachment download links
   */
  private buildAttachmentLinksHtml(attachments: UploadedAttachment[]): string {
    if (attachments.length === 0) return '';

    const expirationDays = this.s3Handler
      ? Math.floor(this.s3Handler.config.urlExpirationSeconds / 86400)
      : 7;

    const links = attachments
      .map(
        (att) =>
          `<li><a href="${att.downloadUrl}">${att.originalFilename}</a> (${this.formatFileSize(att.size)})</li>`
      )
      .join('\n');

    return `
<div style="margin-top: 20px; padding: 15px; border: 1px solid #ddd; border-radius: 5px; background-color: #f9f9f9;">
  <h3 style="margin-top: 0; color: #333;">Attachments</h3>
  <p style="color: #666; font-size: 14px;">The following attachments are available for download (links expire in ${expirationDays} days):</p>
  <ul style="list-style-type: none; padding: 0;">
    ${links}
  </ul>
</div>
`;
  }

  /**
   * Build plain text section with attachment download links
   */
  private buildAttachmentLinksText(attachments: UploadedAttachment[]): string {
    if (attachments.length === 0) return '';

    const expirationDays = this.s3Handler
      ? Math.floor(this.s3Handler.config.urlExpirationSeconds / 86400)
      : 7;

    const links = attachments
      .map((att) => `- ${att.originalFilename} (${this.formatFileSize(att.size)}): ${att.downloadUrl}`)
      .join('\n');

    return `
---
Attachments (links expire in ${expirationDays} days):

${links}
`;
  }

  /**
   * Format file size in human-readable format
   */
  private formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }
}