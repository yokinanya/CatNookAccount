import { Entity, PrimaryKey, Property } from '@mikro-orm/core';

@Entity({ tableName: 'oauth_clients' })
export class OauthClient {
  @PrimaryKey()
  id!: number;

  @Property({ nullable: true, fieldName: 'userId' })
  userId?: number;

  @Property({ default: '' })
  name!: string;

  @Property({ length: 100, default: '' })
  secret!: string;

  @Property({ type: 'text' })
  redirect!: string;

  @Property({ type: 'text', nullable: true, fieldName: 'redirectUris' })
  redirectUris?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'allowedScopes' })
  allowedScopes?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'grantTypes' })
  grantTypes?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'responseTypes' })
  responseTypes?: string;

  @Property({
    length: 64,
    default: 'client_secret_basic',
    fieldName: 'tokenEndpointAuthMethod',
  })
  tokenEndpointAuthMethod!: string;

  @Property({ default: false, fieldName: 'requirePkce' })
  requirePkce!: boolean;

  @Property({ type: 'text', nullable: true, fieldName: 'logoUri' })
  logoUri?: string;

  @Property({ type: 'text', nullable: true, fieldName: 'clientUri' })
  clientUri?: string;

  @Property({ type: 'text', nullable: true })
  contacts?: string;

  @Property({ nullable: true, fieldName: 'createdAt' })
  createdAt?: Date;

  @Property({ nullable: true, fieldName: 'updatedAt' })
  updatedAt?: Date;
}
