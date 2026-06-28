import { Entity, PrimaryKey, Property } from '@mikro-orm/core';

@Entity({ tableName: 'oauth_refresh_tokens' })
export class OauthRefreshToken {
  @PrimaryKey({ length: 100 })
  id!: string;

  @Property({ length: 100 })
  access_token_id!: string;

  @Property({ nullable: true, fieldName: 'userId' })
  userId?: number;

  @Property({ nullable: true, fieldName: 'clientId' })
  clientId?: number;

  @Property({ type: 'text', nullable: true })
  scopes?: string;

  @Property({ nullable: true, fieldName: 'revokedAt' })
  revokedAt?: Date;

  @Property({ nullable: true, fieldName: 'expiredAt' })
  expiredAt?: Date;
}
