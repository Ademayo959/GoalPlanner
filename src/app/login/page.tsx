import { PinPad } from "./pin-pad";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <h1 className="mb-1 text-2xl font-semibold">Goal Helper</h1>
      <p className="mb-10 text-sm text-muted">Enter your PIN</p>
      <PinPad />
    </main>
  );
}
