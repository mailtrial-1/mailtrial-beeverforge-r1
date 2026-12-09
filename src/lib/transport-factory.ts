import { transportKind, MailTransport } from "./transport";
import { MockTransport } from "./mock-transport";
import { MailtrapTransport } from "./mailtrap-transport";

let mock: MockTransport | null = null;
let mailtrap: MailtrapTransport | null = null;

export function getTransport(): MailTransport {
  if (transportKind() === "mailtrap") {
    if (!mailtrap) mailtrap = new MailtrapTransport();
    return mailtrap;
  }
  if (!mock) mock = new MockTransport();
  return mock;
}