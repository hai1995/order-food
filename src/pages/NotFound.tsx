import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';

export function NotFound() {
  return (
    <div className="paper-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Logo />
      <span className="mt-10 flex h-20 w-20 items-center justify-center rounded-3xl bg-cream-deep text-ink/30">
        <Compass size={34} />
      </span>
      <p className="mt-6 font-serif text-5xl font-bold text-ink/20">404</p>
      <h1 className="mt-2 font-serif text-xl font-bold text-ink">这道菜还没有上桌</h1>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink/50">你访问的页面不存在或已被移动，回首页看看吧。</p>
      <Link to="/" className="mt-6">
        <Button size="lg">
          <ArrowLeft size={16} /> 返回首页
        </Button>
      </Link>
    </div>
  );
}
