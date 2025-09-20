import React from 'react';
import ScoreEditor from './components/ScoreEditor';
// Or use the version with the custom hook:
// import ScoreEditorWithHook from './components/ScoreEditorWithHook';

function ScoreEditorExample() {
  // Optional: You can provide an initial MEI file
  const sampleMEI = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <meiHead>
    <fileDesc>
      <titleStmt>
        <title>Sample Harp Score</title>
      </titleStmt>
    </fileDesc>
  </meiHead>
  <music>
    <body>
      <mdiv>
        <score>
          <scoreDef>
            <staffGrp>
              <staffDef n="1" lines="5" clef.shape="G" clef.line="2" key.sig="0" meter.count="4" meter.unit="4"/>
            </staffGrp>
          </scoreDef>
          <section>
            <measure n="1">
              <staff n="1">
                <layer n="1">
                  <note pname="c" oct="5" dur="4"/>
                  <note pname="e" oct="5" dur="4"/>
                  <note pname="g" oct="5" dur="4"/>
                  <note pname="c" oct="6" dur="4"/>
                </layer>
              </staff>
            </measure>
          </section>
        </score>
      </mdiv>
    </body>
  </music>
</mei>`;

  return (
    <div style={{ padding: '20px' }}>
      <h1>Harp Glissando Studio - Score Editor</h1>

      <h2>Empty Score Editor</h2>
      <ScoreEditor />

      <h2>Score Editor with Initial MEI</h2>
      <ScoreEditor initialMEI={sampleMEI} />
    </div>
  );
}

export default ScoreEditorExample;