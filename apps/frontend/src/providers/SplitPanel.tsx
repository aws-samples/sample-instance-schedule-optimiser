import { SplitPanel, SplitPanelProps as SplitPanelOrigProps } from '@cloudscape-design/components';
import { AppLayoutProps } from '@cloudscape-design/components/app-layout';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

type SplitPanelContextType = {
  splitPanelSize: AppLayoutProps['splitPanelSize'];
  splitPanelOpen: AppLayoutProps['splitPanelOpen'];
  onSplitPanelToggle: AppLayoutProps['onSplitPanelToggle'];
  onSplitPanelResize: AppLayoutProps['onSplitPanelResize'];
  splitPanelContent: AppLayoutProps['splitPanel'];
  setSplitPanelContent: (header: SplitPanelOrigProps['header'], content: SplitPanelOrigProps['children']) => void;
};

const initialData: SplitPanelContextType = {
  splitPanelSize: 300,
  splitPanelOpen: false,
  onSplitPanelToggle: undefined,
  onSplitPanelResize: undefined,
  splitPanelContent: undefined,
  setSplitPanelContent: () => undefined,
};

const SplitPanelContext = createContext<SplitPanelContextType>(initialData);

type SplitPanelProviderProps = {
  children: React.ReactNode;
  initialOpen?: boolean;
  initialSize?: number;
};

export const SplitPanelProvider: React.FC<SplitPanelProviderProps> = ({ children, initialOpen, initialSize }) => {
  const [splitPanelSize, setSplitPanelSize] = useState(initialSize ? initialSize : initialData.splitPanelSize);
  const [splitPanelOpen, setSplitPanelOpen] = useState(initialOpen ? initialOpen : initialData.splitPanelOpen);
  const [splitPanelContentData, setSplitPanelContentData] = useState<{
    header: SplitPanelOrigProps['header'];
    content: SplitPanelOrigProps['children'];
  }>({ header: '', content: undefined });

  const onSplitPanelResize = ({ detail: { size } }: { detail: { size: number } }) => {
    setSplitPanelSize(size);
  };

  const onSplitPanelToggle = ({ detail: { open } }: { detail: { open: boolean } }) => {
    setSplitPanelOpen(open);
  };

  const splitPanelContent = useMemo(() => {
    return (
      <SplitPanel closeBehavior="hide" header={splitPanelContentData.header}>
        {splitPanelContentData.content}
      </SplitPanel>
    );
  }, [splitPanelContentData]);

  const setSplitPanelContent = useCallback(
    (header: SplitPanelOrigProps['header'], content: SplitPanelOrigProps['children']) => {
      setSplitPanelContentData({
        header,
        content,
      });
      setSplitPanelOpen(true);
    },
    [],
  );

  return (
    <SplitPanelContext.Provider
      value={{
        splitPanelContent,
        setSplitPanelContent,
        onSplitPanelResize,
        onSplitPanelToggle,
        splitPanelSize,
        splitPanelOpen,
      }}>
      {children}
    </SplitPanelContext.Provider>
  );
};

export function useSplitPanel() {
  const context = useContext(SplitPanelContext);
  if (!context) {
    throw new Error('useSplitPanel must be used within an SplitPanelProvider');
  }
  return context;
}
