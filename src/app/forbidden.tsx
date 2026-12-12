import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <h2 className="text-2xl font-bold text-gray-800 mb-2">アクセス権限がありません</h2>
      <p className="text-gray-500 mb-4">このページにアクセスする権限がありません。</p>
      <Link href="/" className="text-blue-600 hover:underline">トップに戻る</Link>
    </div>
  );
}
