import { useEffect, useRef, useState, useCallback } from 'react';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';

interface VerovioOptions {
  scale?: number;
  pageWidth?: number;
  pageHeight?: number;
  adjustPageHeight?: boolean;
  footer?: string;
  header?: string;
  breaks?: string;
  mmOutput?: boolean;
}

interface UseVerovioReturn {
  toolkit: VerovioToolkit | null;
  isLoading: boolean;
  svgContent: string;
  loadMEI: (mei: string) => void;
  renderScore: () => void;
  setOptions: (options: VerovioOptions) => void;
  getMEI: () => string;
}

export const useVerovio = (
  initialMEI?: string,
  initialOptions?: VerovioOptions
): UseVerovioReturn => {
  const [isLoading, setIsLoading] = useState(true);
  const [svgContent, setSvgContent] = useState('');
  const [currentMEI, setCurrentMEI] = useState(initialMEI || '');
  const toolkitRef = useRef<VerovioToolkit | null>(null);

  const defaultOptions: VerovioOptions = {
    scale: 40,
    pageWidth: 2000,
    pageHeight: 500,
    adjustPageHeight: true,
    footer: 'none',
    header: 'none',
    breaks: 'none',
    mmOutput: false,
    ...initialOptions,
  };

  // Initialize Verovio toolkit
  useEffect(() => {
    const initializeToolkit = async () => {
      try {
        setIsLoading(true);

        // Initialize Verovio WebAssembly module
        const verovioModule = await createVerovioModule();
        const vrvToolkit = new VerovioToolkit(verovioModule);

        // Set default options
        vrvToolkit.setOptions(defaultOptions);

        // Load initial MEI if provided
        if (initialMEI) {
          vrvToolkit.loadData(initialMEI);
          const svg = vrvToolkit.renderToSVG(1);
          setSvgContent(svg);
        }

        toolkitRef.current = vrvToolkit;
      } catch (error) {
        console.error('Error initializing Verovio:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initializeToolkit();

    // Cleanup
    return () => {
      toolkitRef.current = null;
    };
  }, []);

  // Load MEI data
  const loadMEI = useCallback((mei: string) => {
    if (!toolkitRef.current) {
      console.warn('Verovio toolkit not initialized');
      return;
    }

    try {
      toolkitRef.current.loadData(mei);
      setCurrentMEI(mei);
      renderScore();
    } catch (error) {
      console.error('Error loading MEI:', error);
    }
  }, []);

  // Render score to SVG
  const renderScore = useCallback(() => {
    if (!toolkitRef.current) {
      console.warn('Verovio toolkit not initialized');
      return;
    }

    try {
      const svg = toolkitRef.current.renderToSVG(1);
      setSvgContent(svg);
    } catch (error) {
      console.error('Error rendering score:', error);
    }
  }, []);

  // Update Verovio options
  const setOptions = useCallback((options: VerovioOptions) => {
    if (!toolkitRef.current) {
      console.warn('Verovio toolkit not initialized');
      return;
    }

    try {
      toolkitRef.current.setOptions(options);
      // Re-render with new options if MEI is loaded
      if (currentMEI) {
        renderScore();
      }
    } catch (error) {
      console.error('Error setting Verovio options:', error);
    }
  }, [currentMEI, renderScore]);

  // Get current MEI
  const getMEI = useCallback(() => {
    if (!toolkitRef.current) {
      console.warn('Verovio toolkit not initialized');
      return '';
    }

    try {
      return toolkitRef.current.getMEI();
    } catch (error) {
      console.error('Error getting MEI:', error);
      return '';
    }
  }, []);

  return {
    toolkit: toolkitRef.current,
    isLoading,
    svgContent,
    loadMEI,
    renderScore,
    setOptions,
    getMEI,
  };
};