type Props = {
  href: string | null | false;
  remember: () => object;
  class?: string;
};

export default function PrintStudioLink({ href, remember, class: className }: Props) {
  if (!href) return null;
  return <a class={className} href={href} onClick={() => history.replaceState({ ...history.state, ...remember() }, '')}>
    Примерить дизайн <span aria-hidden="true">↗</span>
  </a>;
}
