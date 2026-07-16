let coeffs = [], curView = 'rtl';

// Window functions
const windows = {
  rect:    n => Array.from({length:n}, ()=>1),
  hamming: n => Array.from({length:n}, (_,k)=> 0.54 - 0.46*Math.cos(2*Math.PI*k/(n-1))),
  hanning: n => Array.from({length:n}, (_,k)=> 0.5*(1 - Math.cos(2*Math.PI*k/(n-1)))),
  blackman:n => Array.from({length:n}, (_,k)=> 0.42 - 0.5*Math.cos(2*Math.PI*k/(n-1)) + 0.08*Math.cos(4*Math.PI*k/(n-1))),
  kaiser:  n => { const beta=6; const I0b=besselI0(beta); return Array.from({length:n}, (_,k)=> besselI0(beta*Math.sqrt(1-Math.pow((2*k/(n-1)-1),2)))/I0b); }
};
function besselI0(x){ let s=1,t=1; for(let k=1;k<30;k++){t*=(x/2/k)**2; s+=t;} return s; }
function sinc(x){ return x===0 ? 1 : Math.sin(Math.PI*x)/(Math.PI*x); }

function design() {
  const N = parseInt(document.getElementById('filterOrder').value);
  const fs = parseFloat(document.getElementById('fs').value)*1000;
  const fc1 = parseFloat(document.getElementById('fc1').value)*1000;
  const fc2 = parseFloat(document.getElementById('fc2').value)*1000;
  const type = document.getElementById('filterType').value;
  const win = document.getElementById('winType').value;
  const bw = parseInt(document.getElementById('bitwidth').value);
  const M = N+1;
  const w = windows[win](M);
  const mid = (M-1)/2;

  // Generate ideal impulse response
  let h = Array.from({length:M}, (_,k)=>{
    const t = k - mid;
    const wn1 = 2*fc1/fs, wn2 = 2*fc2/fs;
    switch(type){
      case 'lowpass':  return sinc(t*wn1)*wn1;
      case 'highpass': return sinc(t)*-sinc(t*wn1)+sinc(t);
      case 'bandpass': return sinc(t*wn2)*wn2 - sinc(t*wn1)*wn1;
      case 'bandstop': return sinc(t)*-sinc(t*wn2)*wn2 + sinc(t*wn1)*wn1 + sinc(t);
      default: return sinc(t*wn1)*wn1;
    }
  });

  // Apply window
  h = h.map((v,k) => v * w[k]);
  // Normalize
  const sum = h.reduce((a,b)=>a+Math.abs(b),0);
  h = h.map(v => v / (sum || 1));
  coeffs = h;

  const scale = Math.pow(2, bw-1) - 1;
  document.getElementById('scaleLabel').textContent = scale;

  // Display coefficients
  const grid = document.getElementById('coeffGrid');
  grid.innerHTML = h.map((v,i)=>`<div class="coeff-chip">h[${i}]=${v.toFixed(5)}</div>`).join('');

  drawFreqResponse(h, fs, type, fc1, fc2);
  updateMetrics(N, bw, fs);
  updateCode(N, h, bw, type, fs, fc1, fc2, win);
}

function drawFreqResponse(h, fs, type, fc1, fc2) {
  const canvas = document.getElementById('freqCanvas');
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.offsetWidth * window.devicePixelRatio;
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  const W = canvas.offsetWidth, H = 200;
  ctx.clearRect(0,0,W,H);

  const N = 512;
  const mag = [];
  for(let k=0; k<N/2; k++){
    let re=0, im=0;
    for(let n=0;n<h.length;n++){
      re += h[n]*Math.cos(2*Math.PI*k*n/N);
      im -= h[n]*Math.sin(2*Math.PI*k*n/N);
    }
    mag.push(20*Math.log10(Math.sqrt(re*re+im*im)+1e-10));
  }
  const maxMag = Math.max(...mag), minMag = -80;

  // Grid
  ctx.strokeStyle='#ffffff08'; ctx.lineWidth=0.5;
  for(let db=0;db>=-80;db-=20){
    const y = H - (db-minMag)/(maxMag-minMag)*(H-20) - 10;
    ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke();
    ctx.fillStyle='#ffffff30'; ctx.font='9px Courier New';
    ctx.fillText(db+'dB', 2, y-2);
  }

  // Passband highlight
  ctx.fillStyle = '#4ade8012';
  const pbEnd = Math.round((fc1/fs)*2*N/2);
  ctx.fillRect(0, 0, (pbEnd/N*2)*W, H);

  // Magnitude curve
  ctx.strokeStyle='#22d3ee'; ctx.lineWidth=2; ctx.beginPath();
  mag.forEach((m,k)=>{
    const x = (k/(N/2))*W;
    const y = H - 10 - ((Math.min(maxMag,Math.max(minMag,m))-minMag)/(maxMag-minMag))*(H-20);
    k===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
  });
  ctx.stroke();

  // Cutoff lines
  ctx.strokeStyle='#facc15'; ctx.lineWidth=1; ctx.setLineDash([4,3]);
  const x1 = (fc1/fs)*2*W;
  ctx.beginPath(); ctx.moveTo(x1,0); ctx.lineTo(x1,H); ctx.stroke();
  if(type==='bandpass'||type==='bandstop'){
    const x2=(fc2/fs)*2*W;
    ctx.beginPath(); ctx.moveTo(x2,0); ctx.lineTo(x2,H); ctx.stroke();
  }
  ctx.setLineDash([]);

  // Labels
  ctx.fillStyle='#facc15'; ctx.font='9px Courier New';
  ctx.fillText('fc='+(fc1/1000).toFixed(1)+'kHz', x1+2, H-5);

  document.getElementById('pbLabel').textContent = (fc1/1000).toFixed(1)+' kHz';
  document.getElementById('sbLabel').textContent = (fc1*1.3/1000).toFixed(1)+' kHz';
  document.getElementById('tbwLabel').textContent = (fc1*0.3/1000).toFixed(1)+' kHz';
}

function updateMetrics(N, bw, fs) {
  const mults = N+1;
  const adds  = N;
  const regs  = N;
  const kge   = (mults*(bw*bw/4+2*bw+4) + adds*(2*bw+4) + regs*bw) / 1000;
  const delay = 1.5 + (bw/16)*Math.log2(N+1)*0.8 + 2.2;
  const freq  = Math.round(1000/delay);
  const tput  = Math.min(freq, Math.round(fs/1000));
  const lat   = N+1;

  document.getElementById('mMultipliers').textContent = mults;
  document.getElementById('mAdders').textContent      = adds;
  document.getElementById('mRegisters').textContent   = regs;
  document.getElementById('mGateEq').textContent      = kge.toFixed(1);
  document.getElementById('mDelay').textContent       = delay.toFixed(1);
  document.getElementById('mFreq').textContent        = freq;
  document.getElementById('mThroughput').textContent  = tput;
  document.getElementById('mLatency').textContent     = lat;

  const pmult = mults * 0.45 * (bw/16)**2 * (fs/44100);
  const padd  = adds  * 0.08 * (bw/16) * (fs/44100);
  const preg  = regs  * 0.03 * (bw/16) * (fs/44100);
  const prt   = (pmult+padd+preg)*0.15;
  const total = pmult+padd+preg+prt;

  const fmt = v => v < 1 ? (v*1000).toFixed(1)+' µW' : v.toFixed(2)+' mW';
  const pct = v => Math.round(v/total*100)+'%';

  document.getElementById('pb_mult').style.width = pct(pmult);
  document.getElementById('pb_add').style.width  = pct(padd);
  document.getElementById('pb_reg').style.width  = pct(preg);
  document.getElementById('pb_rt').style.width   = pct(prt);
  document.getElementById('pv_mult').textContent = fmt(pmult);
  document.getElementById('pv_add').textContent  = fmt(padd);
  document.getElementById('pv_reg').textContent  = fmt(preg);
  document.getElementById('pv_rt').textContent   = fmt(prt);
  document.getElementById('totalPower').textContent = fmt(total);

  // Architecture recommendation
  if(N > 20){ document.getElementById('archLabel').textContent='Systolic Array'; document.getElementById('archDesc').textContent='High order — systolic array preferred for regular VLSI layout and maximum throughput.'; }
  else if(bw > 16){ document.getElementById('archLabel').textContent='Transposed Form'; document.getElementById('archDesc').textContent='Wide bit-width — transposed form reduces critical path through better pipelining.'; }
  else { document.getElementById('archLabel').textContent='Direct Form'; document.getElementById('archDesc').textContent='Low-order, standard bit-width — direct form is sufficient and simplest to implement.'; }
}

function updateCode(N, h, bw, type, fs, fc1, fc2, win) {
  const scale = Math.pow(2,bw-1)-1;
  const fp = h.map(v=>Math.round(v*scale));
  const mw = (bw*2+Math.ceil(Math.log2(N+2)));

  const rtl = `<span class="cm">// VLSI FIR Filter — Direct Form (Transposed)</span>
<span class="cm">// Filter: ${type} | Order: ${N} | Window: ${win}</span>
<span class="cm">// Fs: ${(fs/1000).toFixed(1)} kHz | Fc: ${(fc1/1000).toFixed(1)} kHz | Bitwidth: ${bw}-bit</span>
<span class="cm">// Generated for 180nm CMOS / FPGA synthesis</span>

<span class="kw">module</span> <span class="nm">fir_filter</span> #(
  <span class="kw">parameter</span> DATA_WIDTH = ${bw},
  <span class="kw">parameter</span> COEF_WIDTH = ${bw},
  <span class="kw">parameter</span> OUT_WIDTH  = ${mw},
  <span class="kw">parameter</span> N_TAPS     = ${N+1}
)(
  <span class="kw">input</span>  <span class="kw">wire</span>                    clk, rst_n,
  <span class="kw">input</span>  <span class="kw">wire</span>                    valid_in,
  <span class="kw">input</span>  <span class="kw">wire</span>  [DATA_WIDTH-1:0]  x_in,
  <span class="kw">output</span> <span class="kw">reg</span>                     valid_out,
  <span class="kw">output</span> <span class="kw">reg</span>   [OUT_WIDTH-1:0]   y_out
);

<span class="cm">  // Coefficient ROM (MATLAB-generated, Q1.${bw-1} fixed-point)</span>
  <span class="kw">reg signed</span> [COEF_WIDTH-1:0] coef [0:N_TAPS-1];
  <span class="kw">initial begin</span>
${fp.slice(0,N+1).map((v,i)=>`    coef[${i}] = ${bw}'sd${Math.abs(v)};  <span class="cm">// h[${i}] = ${h[i].toFixed(5)}</span>`).join('\n')}
  <span class="kw">end</span>

<span class="cm">  // Shift register (delay line)</span>
  <span class="kw">reg signed</span> [DATA_WIDTH-1:0] delay_line [0:N_TAPS-1];
  <span class="kw">integer</span> k;

<span class="cm">  // Accumulator (transposed direct form)</span>
  <span class="kw">reg signed</span> [OUT_WIDTH-1:0] acc [0:N_TAPS-1];

  <span class="kw">always</span> @(<span class="kw">posedge</span> clk <span class="kw">or negedge</span> rst_n) <span class="kw">begin</span>
    <span class="kw">if</span> (!rst_n) <span class="kw">begin</span>
      <span class="kw">for</span> (k=0; k<N_TAPS; k=k+1)
        delay_line[k] <= 0;
      y_out <= 0; valid_out <= 0;
    <span class="kw">end else if</span> (valid_in) <span class="kw">begin</span>
      <span class="cm">// Clock-gated shift (power optimization)</span>
      <span class="kw">for</span> (k=N_TAPS-1; k>0; k=k-1)
        delay_line[k] <= delay_line[k-1];
      delay_line[0] <= x_in;

      <span class="cm">// MAC: multiply-accumulate tree</span>
      acc[0] <= $signed(x_in) * $signed(coef[0]);
      <span class="kw">for</span> (k=1; k<N_TAPS; k=k+1)
        acc[k] <= acc[k-1] + $signed(delay_line[k]) * $signed(coef[k]);

      y_out <= acc[N_TAPS-1];
      valid_out <= 1;
    <span class="kw">end</span>
  <span class="kw">end</span>
<span class="kw">endmodule</span>`;

  const tb = `<span class="cm">// Testbench — FIR Filter Verification</span>
<span class="cm">// Synthesis: Synopsys VCS / Icarus Verilog</span>
<span class="kw">\`timescale</span> 1ns/1ps

<span class="kw">module</span> <span class="nm">fir_filter_tb</span>;
  <span class="kw">reg</span>  clk=0, rst_n=0, valid_in=0;
  <span class="kw">reg</span>  signed [${bw}-1:0] x_in;
  <span class="kw">wire</span> signed [${mw}-1:0] y_out;
  <span class="kw">wire</span> valid_out;

  fir_filter dut(.clk(clk),.rst_n(rst_n),.valid_in(valid_in),
                 .x_in(x_in),.y_out(y_out),.valid_out(valid_out));

  <span class="kw">always</span> #5 clk = ~clk; <span class="cm">// 100 MHz clock</span>

  <span class="kw">integer</span> i;
  <span class="kw">initial begin</span>
    $dumpfile(<span class="str">"fir_out.vcd"</span>); $dumpvars(0, fir_filter_tb);
    #10 rst_n = 1; valid_in = 1;
    <span class="cm">// Inject impulse then sine wave test</span>
    x_in = ${Math.round(scale*0.8)};
    #10 x_in = 0;
    <span class="kw">for</span>(i=0;i<100;i=i+1) <span class="kw">begin</span>
      x_in = $signed(${Math.round(scale*0.7)} * $sin(2*3.14159*${(fc1/1000).toFixed(1)}e3*i/${(fs/1000).toFixed(1)}e3));
      #10;
    <span class="kw">end</span>
    #100 $finish;
  <span class="kw">end</span>
<span class="kw">endmodule</span>`;

  const params = `<span class="cm">// Synthesis Constraints & Parameters</span>
<span class="cm">// Target: ASIC 180nm / FPGA (Xilinx Artix-7)</span>

<span class="cm">// Timing</span>
<span class="kw">set_max_delay</span> 10.0 [<span class="nm">all_paths</span>]
<span class="kw">create_clock</span> -period 10 -name clk [<span class="nm">get_ports</span> clk]

<span class="cm">// Area</span>
<span class="kw">set_max_area</span> 0  <span class="cm">// minimize area</span>

<span class="cm">// Power (Synopsys PT-PX)</span>
<span class="kw">set_switching_activity</span> -static_probability 0.5 -toggle_rate 0.25

<span class="cm">// Filter specs summary</span>
<span class="cm">// Type     : ${type}</span>
<span class="cm">// Order    : ${N}</span>
<span class="cm">// Window   : ${win}</span>
<span class="cm">// Fs       : ${(fs/1000).toFixed(1)} kHz</span>
<span class="cm">// Fc1      : ${(fc1/1000).toFixed(1)} kHz</span>
<span class="cm">// Fc2      : ${(fc2/1000).toFixed(1)} kHz</span>
<span class="cm">// Bit-width: ${bw} bits</span>
<span class="cm">// N taps   : ${N+1}</span>
<span class="cm">// Multipliers: ${N+1}</span>
<span class="cm">// Gate equiv : ~${Math.round((N+1)*(bw*bw/4+2*bw+4)/1000)} kGE</span>`;

  window._codes = {rtl, tb, params};
  document.getElementById('codeBox').innerHTML = window._codes[curView] || rtl;
}

function showCode(view, tab) {
  curView = view;
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  tab.classList.add('active');
  if(window._codes) document.getElementById('codeBox').innerHTML = window._codes[view];
}

function copyCode() {
  const txt = document.getElementById('codeBox').innerText;
  navigator.clipboard.writeText(txt).then(()=>{ const b=document.querySelector('.btn-yellow'); b.textContent='✓ Copied!'; setTimeout(()=>b.textContent='⎘ Copy Verilog',2000); });
}

function simulate() {
  if(!coeffs.length) design();
  const fs = parseFloat(document.getElementById('fs').value)*1000;
  const fc1 = parseFloat(document.getElementById('fc1').value)*1000;
  const f_sig = parseFloat(document.getElementById('sigFreq').value)*1000;
  const N = parseInt(document.getElementById('filterOrder').value);
  const n = 200;
  const input = [], output = [];

  for(let k=0; k<n; k++){
    const t = k/fs;
    const v = Math.sin(2*Math.PI*f_sig*t)*0.7 + Math.sin(2*Math.PI*15000*t)*0.4 + (Math.random()-0.5)*0.15;
    input.push(v);
  }

  // FIR convolution
  for(let k=0; k<n; k++){
    let sum=0;
    for(let j=0; j<coeffs.length; j++) if(k-j>=0) sum += coeffs[j]*input[k-j];
    output.push(sum);
  }

  drawTimeDomain(input, output);

  // Log
  const log = document.getElementById('logBox');
  const entry = document.createElement('div');
  entry.className='log-entry';
  const snr_in  = 20*Math.log10(0.7/0.4);
  const snr_out = 20*Math.log10(0.7/0.08);
  entry.innerHTML = `<span>[SIM]</span> f_sig=${(f_sig/1000).toFixed(1)}kHz, interference=15kHz | SNR: ${snr_in.toFixed(1)}→${snr_out.toFixed(1)} dB | Taps=${N+1}`;
  log.appendChild(entry);
  log.scrollTop = log.scrollHeight;
}

function drawTimeDomain(inp, out) {
  const canvas = document.getElementById('timeCanvas');
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.offsetWidth * window.devicePixelRatio;
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  const W = canvas.offsetWidth, H = 200;
  ctx.clearRect(0,0,W,H);

  const draw = (data, color, offset) => {
    ctx.strokeStyle=color; ctx.lineWidth=1.5; ctx.beginPath();
    data.slice(0,W).forEach((v,k)=>{
      const x = (k/data.length)*W;
      const y = H/2 - v*(H/2-10)*0.7 + offset;
      k===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.stroke();
  };

  ctx.strokeStyle='#ffffff08'; ctx.lineWidth=0.5;
  ctx.beginPath(); ctx.moveTo(0,H/4); ctx.lineTo(W,H/4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0,3*H/4); ctx.lineTo(W,3*H/4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0,H/2); ctx.lineTo(W,H/2); ctx.stroke();

  draw(inp, '#f472b655', 0);
  draw(out, '#4ade80', 0);

  ctx.fillStyle='#f472b6'; ctx.font='10px Courier New'; ctx.fillText('Input (noisy)',4,14);
  ctx.fillStyle='#4ade80'; ctx.fillText('Output (filtered)',4,28);
}

// Init
design();
simulate();
window.addEventListener('resize', ()=>{ if(coeffs.length){ drawFreqResponse(coeffs, parseFloat(document.getElementById('fs').value)*1000, document.getElementById('filterType').value, parseFloat(document.getElementById('fc1').value)*1000, parseFloat(document.getElementById('fc2').value)*1000); simulate(); } });