import React, { useEffect, useRef } from 'react';

const SimpleVexFlowTest: React.FC = () => {
  const divRef = useRef<HTMLDivElement>(null);
  const [error, setError] = React.useState<string>('');
  const [success, setSuccess] = React.useState(false);

  useEffect(() => {
    console.log('SimpleVexFlowTest mounting...');

    try {
      // Try to import VexFlow
      const Vex = (window as any).Vex || require('vexflow').Vex;

      if (!Vex || !Vex.Flow) {
        setError('VexFlow not found');
        console.error('VexFlow not available:', Vex);
        return;
      }

      const VF = Vex.Flow;
      console.log('VexFlow loaded!', VF);

      if (divRef.current) {
        // Clear any previous content
        divRef.current.innerHTML = '';

        // Create renderer
        const renderer = new VF.Renderer(divRef.current, VF.Renderer.Backends.SVG);
        renderer.resize(500, 150);
        const context = renderer.getContext();

        // Create and draw a simple stave
        const stave = new VF.Stave(10, 0, 400);
        stave.addClef('treble');
        stave.setContext(context).draw();

        // Create a simple note
        const notes = [
          new VF.StaveNote({ keys: ['c/4'], duration: 'q' })
        ];

        // Create voice and formatter
        const voice = new VF.Voice({ num_beats: 1, beat_value: 4 });
        voice.addTickables(notes);

        const formatter = new VF.Formatter().joinVoices([voice]).format([voice], 350);
        voice.draw(context, stave);

        setSuccess(true);
        console.log('VexFlow render successful!');
      }
    } catch (err: any) {
      setError(err.message || 'Unknown error');
      console.error('VexFlow error:', err);
    }
  }, []);

  return (
    <div style={{
      padding: '20px',
      background: 'white',
      border: '2px solid #ccc',
      borderRadius: '10px',
      margin: '20px'
    }}>
      <h2>Simple VexFlow Test</h2>

      {error && (
        <div style={{ color: 'red', padding: '10px', background: '#fee', borderRadius: '5px', marginBottom: '10px' }}>
          Error: {error}
        </div>
      )}

      {success && (
        <div style={{ color: 'green', padding: '10px', background: '#efe', borderRadius: '5px', marginBottom: '10px' }}>
          ✓ VexFlow is working!
        </div>
      )}

      <div
        ref={divRef}
        style={{
          minHeight: '150px',
          border: '1px solid #ddd',
          borderRadius: '5px',
          padding: '10px',
          background: '#fafafa'
        }}
      />

      <div style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
        Check browser console for debug messages.
      </div>
    </div>
  );
};

export default SimpleVexFlowTest;