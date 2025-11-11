import { simpleParser, ParsedMail, Attachment, AddressObject } from 'mailparser';
import { S3AttachmentService } from './S3AttachmentService';
import { Mailer, EmailEnvelope, SendResult } from '../mailers/Mailer';
import { logger } from '../utils/logger';
import * as nodemailer from 'nodemailer';
import { Readable } from 'stream';
import { AttachmentService } from './AttachmentService';
import { LinkedAttachment, ProcessedEmail } from '../dtos/MailDto';

export class MailService {
  constructor(
    protected readonly mailer: Mailer,
    protected attachmentService: AttachmentService,
    protected readonly s3AttachmentService: S3AttachmentService
  ) {}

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
      const parsed = await simpleParser(rawEmail);
      const attachmentsToOffload = this.attachmentService.extractAttachmentsToOffLoad(
        parsed.attachments
      );
      const attachmentsToKeep = this.attachmentService.extractAttachmentsToKeep(parsed.attachments);

      if (attachmentsToOffload.length === 0) {
        return {
          rawMessage: rawEmail,
          originalSize,
          processedSize: originalSize,
          attachmentsOffloaded: 0,
          linkedAttachments: [],
        };
      }

      const linkedAttachments: LinkedAttachment[] =
        await this.s3AttachmentService.uploadMany(attachmentsToOffload);

      const rebuiltEmail = await this.rebuildEmail(parsed, attachmentsToKeep, linkedAttachments);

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
        linkedAttachments,
      };
    } catch (error) {
      logger.error('Failed to process email', {
        error: error instanceof Error ? error.message : String(error),
      });

      return {
        rawMessage: rawEmail,
        originalSize: rawEmail.length,
        processedSize: rawEmail.length,
        attachmentsOffloaded: 0,
        linkedAttachments: [],
      };
    }
  }

  private async rebuildEmail(
    parsed: ParsedMail,
    attachmentsToKeep: Attachment[],
    linkedAttachments: LinkedAttachment[]
  ): Promise<Buffer> {
    const attachmentLinksHtml = this.buildAttachmentLinksHtml(linkedAttachments);
    const attachmentLinksText = this.buildAttachmentLinksText(linkedAttachments);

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
    const getAddressText = (
      addr: AddressObject | AddressObject[] | undefined
    ): string | undefined => {
      if (!addr) return undefined;
      if (Array.isArray(addr)) {
        return addr.map((a) => a.text).join(', ');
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
   * Escape HTML special characters to prevent XSS
   */
  private escapeHtml(text: string): string {
    const htmlEscapeMap: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#x27;',
      '/': '&#x2F;',
    };
    return text.replace(/[&<>"'/]/g, (char) => htmlEscapeMap[char]);
  }

  /**
   * Build HTML section with attachment download links
   */
  private buildAttachmentLinksHtml(attachments: LinkedAttachment[]): string {
    if (attachments.length === 0) return '';

    const expirationDays = this.s3AttachmentService
      ? Math.floor(this.s3AttachmentService.config.urlExpirationSeconds / 86400)
      : 7;

    const links = attachments
      .map((att) => {
        const escapedFilename = this.escapeHtml(att.originalFilename);
        const escapedUrl = this.escapeHtml(att.downloadUrl);
        const fileSize = this.formatFileSize(att.size);
        return `<li><a href="${escapedUrl}">${escapedFilename}</a> (${fileSize})</li>`;
      })
      .join('\n');

    return `
<div style="margin-top: 20px; padding: 15px; border: 1px solid #ddd; border-radius: 5px; background-color: #f9f9f9;">
  <h3 style="margin-top: 0; color: #333;">Download your report here</h3>
  <p style="color: #666; font-size: 14px;">The following attachments are available for download (links expire in ${expirationDays} days):</p>
  <ul style="list-style-type: none; padding: 0;">
    ${links}
  </ul>
</div>
`;
  }

  private buildAttachmentLinksText(attachments: LinkedAttachment[]): string {
    if (attachments.length === 0) return '';

    const expirationDays = this.s3AttachmentService
      ? Math.floor(this.s3AttachmentService.config.urlExpirationSeconds / 86400)
      : 7;

    const links = attachments
      .map(
        (att) => `- ${att.originalFilename} (${this.formatFileSize(att.size)}): ${att.downloadUrl}`
      )
      .join('\n');

    return `
---
Attachments (links expire in ${expirationDays} days):

${links}
`;
  }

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
