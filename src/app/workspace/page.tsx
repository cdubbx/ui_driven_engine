import Workspace from "../../workspace/workspace";
import "./workspace.css";

export const metadata = { title: "Learning Workspace · Lesson Lab" };

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ lesson?: string | string[] }> }) {
  const { lesson } = await searchParams;
  return <Workspace initialLesson={typeof lesson === "string" ? lesson : undefined} />;
}
