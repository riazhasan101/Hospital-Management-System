import { useParams } from 'react-router-dom';
import { MODULE_PREVIEWS } from '../data.js';
import { useL } from '../store.js';


export default function ModulePreview() {
  const { moduleKey } = useParams();
  const L = useL();
  const data = MODULE_PREVIEWS[moduleKey];

  if (!data) return <p className="muted">{L('Page not found.', 'পাতাটি পাওয়া যায়নি।')}</p>;

  return (
    <div className="module-preview">
      <div className="status-tag">{L('PLANNED — SEE docs/ROADMAP.md', 'পরবর্তী ধাপ — docs/ROADMAP.md দেখুন')}</div>
      <h1 style={{ fontSize: 24, marginBottom: 4 }}>{data.title}</h1>
      <p className="lede">{data.summary}</p>
      <ul>
        {data.bullets.map((b) => <li key={b}>{b}</li>)}
      </ul>
    </div>
  );
}
