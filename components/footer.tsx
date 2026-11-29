import Link from "next/link";
import { ContactLinks } from "@/components/contact";
import { name, role } from "@/lib/content";

export function Footer() {
  return (
    <footer className="site-footer">
      <p className="footer-name">{name}</p>
      <div className="footer-contact-row">
        <ContactLinks />
        <Link href="/piano/">鋼琴老師介紹</Link>
      </div>
      <p className="footer-role">{role}</p>
    </footer>
  );
}
