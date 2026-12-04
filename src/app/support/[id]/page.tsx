import { SupportThreadPage } from "@/components/features/support";

export default async function SupportThread({ params }: PageProps<"/support/[id]">) {
  const { id } = await params;
  return <SupportThreadPage id={id} />;
}
