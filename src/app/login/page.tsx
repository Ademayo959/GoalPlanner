import { PinPad } from "./pin-pad";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <span className="mb-6 h-3 w-3 rounded-full bg-accent" />
      <h1 className="mb-1 text-[28px] font-semibold tracking-[-0.02em]">Welcome back</h1>
      <p className="mb-10 text-sm text-muted">Enter your PIN</p>
      <PinPad />
    </main>
  );
}
