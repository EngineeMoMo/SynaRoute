/** 命令按词换行：一个参数不拆到两行，比整行还长时才拆开。 */
export function CommandText({ children }: { children: string }) {
  return (
    <>
      {children.split(/(\s+)/).map((part, index) =>
        /\S/.test(part) ? <span key={index} className="inline-block max-w-full">{part}</span> : part,
      )}
    </>
  );
}
