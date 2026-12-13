import { Children, cloneElement, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";

type Sequence = { current: number };

/** Decorates existing DOM nodes in-place (without adding layout wrappers) so each real UI element assembles independently. */
export function decorateMolecularTree(node: ReactNode, active: boolean, sequence: Sequence = { current: 0 }): ReactNode {
  if (Array.isArray(node)) return node.map((child) => decorateMolecularTree(child, active, sequence));
  if (!isValidElement(node)) return node;

  const element = node as ReactElement<Record<string, unknown>>;
  const children = element.props.children as ReactNode;
  const decoratedChildren = children === undefined ? undefined : decorateMolecularTree(children, active, sequence);

  if (typeof element.type !== "string") {
    return decoratedChildren === undefined ? element : cloneElement(element, {}, decoratedChildren);
  }

  const index = sequence.current++;
  const existingStyle = element.props.style && typeof element.props.style === "object"
    ? element.props.style as CSSProperties
    : {};
  return cloneElement(element, {
    "data-mcs-node": "true",
    "data-mcs-node-active": active ? "true" : "false",
    style: { ...existingStyle, "--mcs-node-delay": `${(index % 18) * 22}ms` } as CSSProperties,
  }, decoratedChildren);
}
