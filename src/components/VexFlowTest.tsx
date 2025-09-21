import React, { useEffect, useRef } from 'react';
import Vex from 'vexflow';

const VF = Vex.Flow;

const VexFlowTest: React.FC = () => {
  const divRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const testVexFlow = () => {
      try {
        if (divRef.current) {
          divRef.current.innerHTML = '';

          // Try to use VexFlow 4 API directly
          const renderer = new VF.Renderer(divRef.current, VF.Renderer.Backends.SVG);
          renderer.resize(500, 200);
          const context = renderer.getContext();

          const stave = new VF.Stave(10, 40, 400);
          stave.addClef("treble");
          stave.setContext(context).draw();

          console.log('VexFlow 4.0.3 rendering successful!');
          // Keep the SVG and add status message
          const statusDiv = document.createElement('div');
          statusDiv.innerHTML = '<p style="color: green; margin-top: 20px;">VexFlow 4.0.3 loaded and rendered successfully!</p>';
          divRef.current.appendChild(statusDiv);
        }
      } catch (error) {
        console.error('Error loading VexFlow:', error);
        if (divRef.current) {
          divRef.current.innerHTML = `<p style="color: red;">Error: ${error}</p>`;
        }
      }
    };

    testVexFlow();
  }, []);

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      padding: '20px',
      background: 'white',
      zIndex: 1000
    }}>
      <h1>VexFlow Test Component</h1>
      <p>Check the browser console for debug information.</p>
      <div ref={divRef} style={{ border: '1px solid #ccc', padding: '20px', marginTop: '20px' }}>
        Loading VexFlow...
      </div>
      <div style={{ marginTop: '20px', padding: '10px', background: '#f0f0f0' }}>
        <h3>Why VexFlow examples work:</h3>
        <ul>
          <li><strong>Version compatibility:</strong> Examples often use VexFlow v3 or v4, which have different APIs than v5</li>
          <li><strong>Build tools:</strong> Many examples use webpack or create-react-app, which handle module imports differently than Vite</li>
          <li><strong>CDN vs NPM:</strong> CDN versions sometimes include global variables that npm versions don't</li>
          <li><strong>ES modules:</strong> Vite uses native ES modules which can have issues with some libraries</li>
        </ul>
        <p><strong>Solution:</strong> We've downgraded to VexFlow 4.0.3 to match the working examples.</p>
      </div>
    </div>
  );
};

export default VexFlowTest;