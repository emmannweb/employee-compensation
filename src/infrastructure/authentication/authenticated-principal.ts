export interface AuthenticatedPrincipal {
  userId: string;
  issuer: string;
  subject: string;
  email: string | null;
}
