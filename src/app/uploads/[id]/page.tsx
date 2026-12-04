import { UploadDetail } from "@/components/features/uploads";

export default async function UploadDetailPage({ params }: PageProps<"/uploads/[id]">) {
  const { id } = await params;
  return <UploadDetail id={id} />;
}
