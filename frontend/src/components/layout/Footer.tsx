import { Link } from 'react-router-dom';
import { AUTHOR } from '../../pages/Contact';

export default function Footer() { return <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-1 py-5 text-[11px] text-[#666]"><span>© 2026 ChessVision · Tác giả: <Link to="/contact" className="text-[#8a8a8a] hover:text-white">{AUTHOR.name}</Link></span><span className="flex gap-3"><a href={`mailto:${AUTHOR.email}`} className="hover:text-white">{AUTHOR.email}</a><a href={AUTHOR.facebook} target="_blank" rel="noreferrer" className="hover:text-white">Facebook</a></span></footer>; }
