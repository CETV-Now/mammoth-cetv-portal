import { NotForScreenCloud } from "@/components/screencloud-redirect";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <NotForScreenCloud>{children}</NotForScreenCloud>;
}
