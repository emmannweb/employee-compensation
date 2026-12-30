import { randomUUID } from 'node:crypto';

export type UserStatus = 'active' | 'disabled';

export interface UserProperties {
  id: string;
  issuer: string;
  subject: string;
  email: string | null;
  status: UserStatus;
  roleId: string | null;
}

export class User {
  private constructor(private readonly properties: UserProperties) {}

  static create(issuer: string, subject: string, email: string | null = null): User {
    return new User({
      id: randomUUID(),
      issuer,
      subject,
      email,
      status: 'active',
      roleId: null,
    });
  }

  static fromPersistence(properties: UserProperties): User {
    return new User({ ...properties });
  }

  assignRole(roleId: string): void {
    this.properties.roleId = roleId;
  }

  removeRole(): void {
    this.properties.roleId = null;
  }

  setStatus(status: UserStatus): void {
    this.properties.status = status;
  }

  updateVerifiedEmail(email: string | null): void {
    this.properties.email = email;
  }

  getId(): string {
    return this.properties.id;
  }

  getIssuer(): string {
    return this.properties.issuer;
  }

  getSubject(): string {
    return this.properties.subject;
  }

  getEmail(): string | null {
    return this.properties.email;
  }

  getStatus(): UserStatus {
    return this.properties.status;
  }

  getRoleId(): string | null {
    return this.properties.roleId;
  }
}
