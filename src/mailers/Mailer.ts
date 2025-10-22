/**
 * Email envelope containing sender, recipients, and raw message data
 */
export interface EmailEnvelope {
  /** Sender email address */
  from: string;
  /** Primary recipients */
  to: string[];
  /** CC recipients (optional) */
  cc?: string[];
  /** BCC recipients (optional) */
  bcc?: string[];
  /** Raw email message in RFC 822 format */
  rawMessage: Buffer;
  /** Additional headers (optional) */
  headers?: Record<string, string>;
}

/**
 * Result of sending an email
 */
export interface SendResult {
  /** Unique message identifier */
  messageId: string;
  /** Mailer backend used */
  mailer: 'ses' | 'mailhog';
  /** Timestamp when email was sent */
  timestamp: Date;
  /** Additional metadata specific to the mailer */
  metadata?: Record<string, any>;
}

/**
 * Mailer interface for sending emails
 * Implementations: SESMailer, MailHogMailer
 */
export interface Mailer {
  /**
   * Send an email
   * @param envelope Email envelope with sender, recipients, and message
   * @returns SendResult with message ID and metadata
   */
  send(envelope: EmailEnvelope): Promise<SendResult>;

  /**
   * Validate the mailer configuration
   * @returns true if configuration is valid
   */
  validateConfiguration(): Promise<boolean>;

  /**
   * Check if the mailer is healthy and can send emails
   * @returns true if mailer is operational
   */
  healthCheck(): Promise<boolean>;
}
