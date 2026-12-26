import { MeetingBlock as MeetingBlockNode } from './node-schema';
import { lazy, Suspense } from 'react';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
const MeetingBlockView = lazy(() => import('../MeetingBlock').then(module => ({ default: module.MeetingBlockView })));

/** The view loads with the first meeting block, so pages without one carry none of the meeting code. */
function MeetingView(props: NodeViewProps) {
  return <Suspense fallback={<NodeViewWrapper className="meetingBlock" data-loading="true"><p contentEditable={false}>Meeting notes…</p></NodeViewWrapper>}><MeetingBlockView {...props} /></Suspense>;
}
// In Markdown:  <div data-type="meeting" data-attrs='{"meetingId":"…"}'>  the notes typed into it  </div>
/** Meeting notes inside a page: a meeting is started or linked here; Summary and Transcript come from it, Notes are the blocks inside. */
export const MeetingBlock = MeetingBlockNode.extend({ addNodeView: () => ReactNodeViewRenderer(MeetingView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('[data-meeting-ui]')) }) });
