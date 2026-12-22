import { useEffect, useRef, useState } from 'react';
import laptopImage from '../assets/transfer-hero/laptop.webp';
import phoneImage from '../assets/transfer-hero/phone.webp';
import fileTileImage from '../assets/transfer-hero/file-tile.webp';
import './TransferHero.css';

export default function TransferHero() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const hasPlayed = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const playOnce = () => {
      if (hasPlayed.current) return;
      hasPlayed.current = true;
      setIsPlaying(true);
    };

    if (!('IntersectionObserver' in window)) {
      playOnce();
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        playOnce();
        observer.disconnect();
      }
    }, { threshold: 0.25 });

    observer.observe(scene);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={sceneRef}
      className={`transfer-hero${isPlaying ? ' is-playing' : ''}`}
      aria-hidden="true"
    >
      <img className="transfer-hero__laptop" src={laptopImage} alt="" fetchPriority="high" />
      <svg className="transfer-hero__arc" viewBox="0 0 1000 460" preserveAspectRatio="none">
        <defs>
          <linearGradient id="transfer-hero-arc-gradient" x1="0" x2="1">
            <stop offset="0" stopColor="#20CF83" stopOpacity=".02" />
            <stop offset=".48" stopColor="#41E6A6" stopOpacity=".26" />
            <stop offset="1" stopColor="#20CF83" stopOpacity=".03" />
          </linearGradient>
        </defs>
        <path d="M 205 210 C 390 95, 605 106, 890 284" fill="none" stroke="url(#transfer-hero-arc-gradient)" strokeWidth="2" />
      </svg>
      <span className="transfer-hero__source-glow" />
      <span className="transfer-hero__destination-glow" />
      <span className="transfer-hero__rest-file">
        <img src={fileTileImage} alt="" />
      </span>
      <span className="transfer-hero__moving-file">
        <img src={fileTileImage} alt="" />
      </span>
      <img className="transfer-hero__phone" src={phoneImage} alt="" />
    </div>
  );
}
