import { auth } from "@/auth";
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import DirectorEvalForm from "./director-eval-form";
import { EVALUATION_ITEMS } from "@/lib/constants";
import { isBeforeDateJST } from "@/lib/date-jst";

export default async function DirectorEvalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const isAdmin = session.user.role === "ADMIN";
  const isDirectorRole = session.user.role === "DIRECTOR";
  const isExecutive = session.user.role === "EXECUTIVE";
  const viewer = (isDirectorRole || isAdmin || isExecutive)
    ? null
    : await prisma.user.findUnique({ where: { id: session.user.id }, select: { can_view_evaluations: true } });
  if (!isDirectorRole && !isAdmin && !isExecutive && !viewer?.can_view_evaluations) redirect("/evaluation");
  const readOnly = !isDirectorRole;

  const { id } = await params;
  const { from } = await searchParams;
  const backHref = from === "admin" ? "/admin/evaluations" : "/director";
  const evaluation = await prisma.evaluation.findUnique({
    where: { id },
    include: { employee: true, scores: true, period: true },
  });

  if (!evaluation) redirect("/director");

  // 部長評価期間が始まる前は閲覧不可（ADMIN除く）
  if (session.user.role !== "ADMIN") {
    const dFrom = evaluation.period.director_deadline_from;
    if (dFrom && isBeforeDateJST(dFrom)) redirect("/director");
  }

  const STATUS_ORDER = ["DRAFT","SUBMITTED_TO_LEADER","SUBMITTED_TO_MANAGER","SUBMITTED_TO_DIRECTOR","SUBMITTED_TO_EXECUTIVE","SUBMITTED_TO_PRESIDENT","COMPLETED"];
  const statusIdx = STATUS_ORDER.indexOf(evaluation.status ?? "");
  // 管理者閲覧（readOnly）は自己・リーダー・課長評価をステータス関係なく表示。
  // 部長評価は仮入力中のため、提出後（SUBMITTED_TO_PRESIDENT以降）になるまで管理者にも非表示。
  const selfVisible     = readOnly || statusIdx >= STATUS_ORDER.indexOf("SUBMITTED_TO_LEADER");
  const leaderVisible   = readOnly || statusIdx >= STATUS_ORDER.indexOf("SUBMITTED_TO_MANAGER");
  const managerVisible  = readOnly || statusIdx >= STATUS_ORDER.indexOf("SUBMITTED_TO_DIRECTOR");
  const directorVisible = statusIdx >= STATUS_ORDER.indexOf("SUBMITTED_TO_PRESIDENT");

  const build = (evaluator: string) => EVALUATION_ITEMS.map((item) => {
    const visible = evaluator === "self"     ? selfVisible
                  : evaluator === "leader"   ? leaderVisible
                  : evaluator === "director" ? directorVisible
                  : managerVisible;
    const s = visible ? evaluation.scores.find((x) => x.item_code === item.code && x.evaluator === evaluator) : undefined;
    return { item_code: item.code, score: s?.score ?? null, comment: s?.comment ?? "" };
  });

  const employeeRole = evaluation.employee.role;
  const managerScores = employeeRole === "MANAGER" ? build("self") : build("manager");
  const leaderScores = employeeRole === "LEADER" ? build("self") : build("leader");

  return (
    <div>
      <div className="mb-4">
        <a href={backHref} className="text-sm text-blue-600 hover:underline">← 一覧に戻る</a>
      </div>
      <h2 className="text-xl font-bold mb-1 text-gray-800">{evaluation.employee.name} の評価</h2>
      <p className="text-sm text-gray-500 mb-6">期間: {evaluation.period.name}</p>

      <DirectorEvalForm
        evaluation={{ id: evaluation.id, status: evaluation.status ?? "", period: { director_deadline: evaluation.period.director_deadline } }}
        selfScores={build("self")}
        leaderScores={leaderScores}
        managerScores={managerScores}
        employeeRole={employeeRole}
        directorScores={build("director")}
        readOnly={readOnly}
      />
    </div>
  );
}
