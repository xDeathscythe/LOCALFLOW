import { useState } from 'react';
import type { NiwaApproval } from '../lib/niwa';

export function Approval({ approval, respond }: { approval: NiwaApproval; respond: (answer: unknown) => void }) {
  const [answers, setAnswers] = useState<Record<string, { answers: string[] }>>({});
  return <div className="niwaApproval"><strong>{approval.title}</strong>{approval.detail && <pre>{approval.detail}</pre>}
    {approval.questions?.map(question => <label key={question.id}>{question.question}<input list={`answers-${question.id}`} onChange={event => setAnswers(current => ({ ...current, [question.id]: { answers: [event.target.value] } }))} /><datalist id={`answers-${question.id}`}>{question.options?.map(option => <option key={option.label} value={option.label}>{option.description}</option>)}</datalist></label>)}
    <div><button onClick={() => respond(approval.questions ? answers : true)}>{approval.questions ? 'Reply' : 'Allow once'}</button><button onClick={() => respond(false)}>Decline</button></div>
  </div>;
}
