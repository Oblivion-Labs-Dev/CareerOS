import { Module } from '@nestjs/common';

export enum ExternalJobBoardIntegrationType {
  OAuthToken = 'OAUTH_TOKEN',
  ApiKey = 'API_KEY',
  SessionCookie = 'SESSION_COOKIE',
}

export interface ExternalJobBoardCredential {
  externalJobBoardCredentialId: string;
  candidateProfileId: string;
  jobBoardName: string;
  integrationType: ExternalJobBoardIntegrationType;
  encryptedCredentialPayload: string;
  credentialExpiresAtUtc: Date | null;
}

export interface WebhookDeliveryPayload {
  webhookDeliveryPayloadId: string;
  sourceSystemName: string;
  eventName: string;
  rawPayloadJson: string;
  receivedAtUtc: Date;
  isProcessed: boolean;
}

@Module({})
export class ConduitModule {}
