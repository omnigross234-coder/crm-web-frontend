import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";

/**
 * Slim top bar shared by the four unauthenticated auth pages (Login,
 * Signup, Forgot Password, Reset Password). Mirrors the height/border
 * pattern of the authenticated app's own header in Layout.tsx, so the
 * brand mark reads the same whether or not you're signed in yet.
 */
export default function AuthHeader() {
  return (
    <header className="border-b border-border/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
        <Link href="/" className="transition-opacity hover:opacity-85">
          <BrandLogo />
        </Link>
      </div>
    </header>
  );
}
