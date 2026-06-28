import { Entity, PrimaryKey, Property } from '@mikro-orm/core';

@Entity({ tableName: 'oauth_auth_codes' })
export class OauthAuthCode {
  @PrimaryKey({ length: 100 })
  id!: string;

  @Property({ fieldName: 'userId' })
  userId!: number;

  @Property({ nullable: true, fieldName: 'clientId' })
  clientId?: number;

  @Property({ type: 'text', nullable: true })
  scopes?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'redirectUri' })
  redirectUri?: string;

  @Property({ type: 'text', nullable: true })
  nonce?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'codeChallenge' })
  codeChallenge?: string;

  @Property({ length: 16, nullable: true, fieldName: 'codeChallengeMethod' })
  codeChallengeMethod?: string;

  @Property({ nullable: true, fieldName: 'authTime' })
  authTime?: Date;

  @Property({ nullable: true, fieldName: 'usedAt' })
  usedAt?: Date;

  @Property({ nullable: true, fieldName: 'expiredAt' })
  expiredAt?: Date;
}
