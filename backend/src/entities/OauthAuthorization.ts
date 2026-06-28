import { Entity, PrimaryKey, Property } from '@mikro-orm/core';

@Entity({ tableName: 'oauth_authorizations' })
export class OauthAuthorization {
  @PrimaryKey()
  id!: number;

  @Property({ fieldName: 'userId' })
  userId!: number;

  @Property({ fieldName: 'clientId' })
  clientId!: number;

  @Property({ type: 'text', nullable: true })
  scopes?: string;

  @Property({ nullable: true, fieldName: 'createdAt' })
  createdAt?: Date;

  @Property({ nullable: true, fieldName: 'updatedAt' })
  updatedAt?: Date;

  @Property({ nullable: true, fieldName: 'revokedAt' })
  revokedAt?: Date;
}