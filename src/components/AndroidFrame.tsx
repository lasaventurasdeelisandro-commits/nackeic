import React from 'react';
import { useApp } from '../context/AppContext';

interface AndroidFrameProps {
  children: React.ReactNode;
  title?: string;
  onBack?: () => void;
  showBack?: boolean;
}

export const AndroidFrame: React.FC<AndroidFrameProps> = ({ children }) => {
  const { theme } = useApp();
  const isDark = theme.mode === 'dark' || (theme.mode === 'system' && true);
  const bgColor = isDark ? (theme.oledBlack ? '#000000' : theme.bgDark) : theme.bgLight;

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden relative select-none"
      style={{ backgroundColor: bgColor }}
    >
      {children}
    </div>
  );
};
