import { Background, Controls, Handle, Position, ReactFlow, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Footprints } from 'lucide-react'
import { useMemo, type KeyboardEvent } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import type { FieldProblem } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { bm, bmv } from './builder-messages'
import type { DefinitionBody } from './definition'
import type { Labels } from './describe'
import { diagram, type StepData } from './diagram'
import { neighbour, type Direction } from './navigate'
import { MARKER_SIZE, NODE_HEIGHT, NODE_WIDTH } from './layout'
import { toGraph } from './model'

/** React Flow's own words, in the user's language (research R1: `ariaLabelConfig`). */
const flow = defineMessages({
  nodeDescription: {
    id: 'builder.flow.node',
    defaultMessage: 'Press Enter or Space to select a step, and Escape to clear the selection.',
  },
  edgeDescription: {
    id: 'builder.flow.edge',
    defaultMessage: 'Press Enter or Space to select a connection, and Escape to clear the selection.',
  },
  controls: { id: 'builder.flow.controls', defaultMessage: 'Diagram controls' },
  zoomIn: { id: 'builder.flow.zoomIn', defaultMessage: 'Zoom in' },
  zoomOut: { id: 'builder.flow.zoomOut', defaultMessage: 'Zoom out' },
  fitView: { id: 'builder.flow.fitView', defaultMessage: 'Fit the workflow to the view' },
  interactive: { id: 'builder.flow.interactive', defaultMessage: 'Toggle interactivity' },
  handle: { id: 'builder.flow.handle', defaultMessage: 'Connection point' },
})

interface MarkerData extends Record<string, unknown> {
  label: string
}

type StepNode = Node<StepData, 'step'>
type MarkerNode = Node<MarkerData, 'marker'>

function StepBox({ data }: NodeProps<StepNode>) {
  const intl = useIntl()
  return (
    <div
      data-reached={data.reached || undefined}
      data-change={data.change}
      className="flex h-full flex-col gap-0.5 overflow-hidden rounded-md border-2 border-foreground/60 bg-background px-3 py-2 text-start text-xs data-[reached]:border-primary data-[reached]:ring-2 data-[reached]:ring-primary data-[change]:border-dashed"
      style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <span className="flex items-center gap-2">
        <span className="font-medium text-muted-foreground">{data.type}</span>
        {data.problems > 0 ? (
          <Badge tone="danger">{intl.formatMessage(bmv.problems, { count: data.problems })}</Badge>
        ) : null}
        {data.change ? (
          <Badge tone={data.change === 'added' ? 'ok' : 'warn'}>
            {intl.formatMessage(data.change === 'added' ? bm.added : bm.changed)}
          </Badge>
        ) : null}
        {data.reached ? (
          <Footprints aria-label={intl.formatMessage(bm.reached)} className="ms-auto size-3.5 text-primary" />
        ) : null}
      </span>
      <span className="truncate text-sm font-semibold" dir="auto">
        {data.title}
      </span>
      <span className="truncate text-muted-foreground" dir="auto">
        {data.who}
      </span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

function MarkerBox({ data }: NodeProps<MarkerNode>) {
  return (
    <div
      className="flex items-center justify-center rounded-full border-2 border-foreground/60 bg-muted text-sm font-semibold"
      style={{ width: MARKER_SIZE * 2, height: MARKER_SIZE }}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} />
      {data.label}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

const nodeTypes = { step: StepBox, marker: MarkerBox }

/**
 * The diagram of a definition (design E06 §2, ADR-0042): laid out automatically, nothing dragged. The Steps view next
 * to it carries the same content for keyboard and screen-reader use. The page keeps the selection (redesign E07 T7):
 * the selected step opens in the builder's side panel (`StepAside`).
 */
export function DefinitionDiagram({
  body,
  labels,
  problems,
  reached,
  changes,
  selected,
  onSelect,
  onRemove,
}: {
  body: DefinitionBody
  labels: Labels
  problems: FieldProblem[]
  /** Steps the last simulation reached. */
  reached?: ReadonlySet<string>
  /** Steps added or changed since the version compared with. */
  changes?: ReadonlyMap<string, 'added' | 'changed'>
  /** The step shown in the side panel. */
  selected?: string | undefined
  /** A step was chosen (click, Enter or Space), or the selection cleared. */
  onSelect?: (id: string | undefined) => void
  /** Delete on a step: set for a draft the user may change; the page asks before removing it. */
  onRemove?: (id: string) => void
}) {
  const intl = useIntl()
  const { nodes, edges } = useMemo(
    () => diagram(intl, body, labels, problems, selected, reached, changes),
    [intl, body, labels, problems, selected, reached, changes],
  )
  const graph = useMemo(() => toGraph(body), [body])

  /** Arrow keys follow the connections; Delete on a step of a draft asks to remove it (design E06 §7). */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const node = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node')
    const id = node?.dataset.id
    if (!node || id === undefined) return
    const keys: Record<string, Direction> = {
      ArrowDown: 'down',
      ArrowUp: 'up',
      ArrowLeft: 'previous',
      ArrowRight: 'next',
    }
    const direction = keys[event.key]
    if (direction) {
      event.preventDefault()
      const to = neighbour(graph, id, direction)
      const target =
        to === undefined
          ? null
          : event.currentTarget.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(to)}"]`)
      target?.focus()
    } else if (
      onRemove &&
      (event.key === 'Delete' || event.key === 'Backspace') &&
      body.steps.some((s) => s.id === id)
    ) {
      event.preventDefault()
      select(id)
      onRemove(id)
    }
  }
  const select = (id: string | undefined) => {
    onSelect?.(id !== undefined && body.steps.some((s) => s.id === id) ? id : undefined)
  }
  const ariaLabelConfig = useMemo(
    () => ({
      'node.a11yDescription.default': intl.formatMessage(flow.nodeDescription),
      'node.a11yDescription.keyboardDisabled': intl.formatMessage(flow.nodeDescription),
      'edge.a11yDescription.default': intl.formatMessage(flow.edgeDescription),
      'controls.ariaLabel': intl.formatMessage(flow.controls),
      'controls.zoomIn.ariaLabel': intl.formatMessage(flow.zoomIn),
      'controls.zoomOut.ariaLabel': intl.formatMessage(flow.zoomOut),
      'controls.fitView.ariaLabel': intl.formatMessage(flow.fitView),
      'controls.interactive.ariaLabel': intl.formatMessage(flow.interactive),
      'handle.ariaLabel': intl.formatMessage(flow.handle),
    }),
    [intl],
  )
  return (
    <figure className="flex flex-col gap-1">
      <div
        role="group"
        aria-label={intl.formatMessage(bm.diagramLabel)}
        onKeyDown={onKeyDown}
        className="h-120 w-full rounded-md border"
        dir="ltr"
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          nodesFocusable
          edgesFocusable
          disableKeyboardA11y
          deleteKeyCode={null}
          fitView
          minZoom={0.2}
          ariaLabelConfig={ariaLabelConfig}
          onNodeClick={(_, node) => {
            select(node.id)
          }}
          onPaneClick={() => {
            select(undefined)
          }}
          onNodesChange={(changes) => {
            // Keyboard selection (Enter or Space on a focused node) arrives as a select change.
            for (const c of changes) if (c.type === 'select' && c.selected) select(c.id)
          }}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <figcaption className="text-xs text-muted-foreground">{intl.formatMessage(bm.diagramHint)}</figcaption>
    </figure>
  )
}
