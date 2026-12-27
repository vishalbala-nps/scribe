/**
 * A link that loads the next page completely. Use it to go to or from a page
 * with a nonce, such as the landing page. Next.js's own link would only swap the
 * content: the weaker security policy of the page before would stay in force,
 * and React would warn about the script that sets dark mode.
 */
export function FullPageLink(props: React.ComponentProps<"a">) {
  return <a {...props} />
}
