import { lazy, Suspense } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { registerBox, writeBox } from './markdown';
const MeetingBlockView = lazy(() => import('../MeetingBlock').then(module => ({ default: module.MeetingBlockView })));

/** The view loads with the first meeting block, so pages without one carry none of the meeting code. */
function MeetingView(props: NodeViewProps) {
  return <Suspense fallback={<NodeViewWrapper className="meetingBlock" data-loading="true"><p contentEditable={false}>Meeting notes…</p></NodeViewWrapper>}><MeetingBlockView {...props} /></Suspense>;
}
// In Markdown:  <div data-type="meeting" data-attrs='{"meetingId":"…"}'>  the notes typed into it  </div>
registerBox('meeting', { node: 'meetingBlock', attributes: ['meetingId', 'blockId'] });
/** Meeting notes inside a page: a meeting is started or linked here; Summary and Transcript come from it, Notes are the blocks inside. */
export const MeetingBlock = Node.create({
  name: 'meetingBlock', group: 'block', content: 'block+', defining: true, isolating: true, draggable: true,
  addAttributes: () => ({ meetingId: { default: null, parseHTML: element => element.getAttribute('data-meeting-id'), renderHTML: attrs => attrs.meetingId ? { 'data-meeting-id': attrs.meetingId } : {} } }),
  parseHTML: () => [{ tag: 'div[data-type="meeting"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'meeting' }), 0],
  renderMarkdown: (node, helpers) => writeBox('meeting', node.attrs, helpers.renderChildren(node.content || [], '\n\n')),
  addNodeView: () => ReactNodeViewRenderer(MeetingView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('[data-meeting-ui]')) }),
});
