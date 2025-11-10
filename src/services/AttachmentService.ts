import { Attachment } from "mailparser";

export class AttachmentService {
    constructor(protected readonly sizeThresholdBytes: number) {}

    public shouldOffloadAttachment(attachment: Attachment): boolean {
        return attachment.size >= this.sizeThresholdBytes;
    }

    public extractAttachmentsToOffLoad(attachments: Attachment[]): Attachment[] {
        const attachmentsToOffload: Attachment[] = [];

        for (const attachment of attachments) {
            if (this.shouldOffloadAttachment(attachment)) {
                attachmentsToOffload.push(attachment);
            }
        }

        return attachmentsToOffload;
    }

    public extractAttachmentsToKeep(attachments: Attachment[]): Attachment[] {
        const attachmentsToKeep: Attachment[] = [];

        for (const attachment of attachments) {
            if (!this.shouldOffloadAttachment(attachment)) {
                attachmentsToKeep.push(attachment);
            }
        }

        return attachmentsToKeep;
    }
}