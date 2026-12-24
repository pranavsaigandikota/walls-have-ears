/** The room on the other side. You only ever see it through the holes. */
export function Neighbour() {
  return (
    <svg className="neighbour" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="lamp-glow">
          <stop offset="0" stopColor="#ffb84a" stopOpacity=".55" />
          <stop offset=".5" stopColor="#d9683f" stopOpacity=".2" />
          <stop offset="1" stopColor="#d9683f" stopOpacity="0" />
        </radialGradient>
        <pattern id="their-paper" width="90" height="900" patternUnits="userSpaceOnUse">
          <rect width="90" height="900" fill="#37193f" />
          <rect width="45" height="900" fill="#30153a" />
        </pattern>
      </defs>
      <rect width="1600" height="900" fill="url(#their-paper)" />
      <rect y="800" width="1600" height="100" fill="#1f0d27" />

      <g fill="#4a2350" stroke="#6b3566" strokeWidth="10">
        <rect x="90" y="110" width="170" height="130" />
        <rect x="1330" y="90" width="150" height="190" />
        <rect x="700" y="40" width="190" height="110" />
      </g>
      <path d="M120 220l45-60 30 34 26-20 26 46z" fill="#7b4170" />
      <circle cx="1405" cy="185" r="42" fill="#7b4170" />

      <g>
        <path d="M330 470h12v340h-12z" fill="#170a1e" />
        <path d="M262 470l34-130h80l34 130z" fill="#c9742f" />
        <circle cx="336" cy="430" r="430" fill="url(#lamp-glow)" />
      </g>

      {/* An armchair, and somebody leaning out of it to listen. */}
      <path d="M560 900V520q0-110 120-110h330q120 0 120 110v380z" fill="#6d2f45" />
      <path d="M500 900V660q0-60 60-60t60 60v240zM1070 900V660q0-60 60-60t60 60v240z" fill="#843a4e" />
      <path d="M640 900q-10-250 100-290h200q110 40 100 290z" fill="#3f6f73" />
      <path d="M790 600h110v60q-55 50-110 0z" fill="#b86f52" />
      <path d="M700 330q0-150 145-150t145 150v90q0 150-145 170-145-20-145-170z" fill="#c97f5e" />
      <path d="M680 380q-30-240 165-240t165 240q-40-110-90-130-90 50-180 20-40 30-60 110z" fill="#cbb8c9" />
      <circle cx="845" cy="125" r="52" fill="#cbb8c9" />
      <g fill="none" stroke="#231029" strokeWidth="9">
        <circle cx="785" cy="395" r="44" fill="#f3dfc0" />
        <circle cx="905" cy="395" r="44" fill="#f3dfc0" />
        <path d="M829 390q16-14 32 0M741 385l-34-14" />
      </g>
      <circle cx="800" cy="398" r="17" fill="#231029" />
      <circle cx="920" cy="398" r="17" fill="#231029" />
      <ellipse cx="848" cy="510" rx="24" ry="18" fill="#6e2a3a" />
      <path d="M975 350q62-26 66 40t-56 78z" fill="#c97f5e" />
      <path d="M990 378q30-10 28 20t-26 34" fill="none" stroke="#8d4c3b" strokeWidth="7" />
      <path d="M1120 760q50-190-36-300-10-60-58-108-24-12-16 20l14 44q-30 20-10 66 14 34 46 46 20 120-10 232z" fill="#b86f52" />

      {/* The cat is interested too. */}
      <path d="M1250 800q-10-190 90-200t100 200z" fill="#140819" />
      <path d="M1278 640l-6-92 46 40h52l44-42-2 96q-8 58-66 58t-68-60z" fill="#140819" />
      <ellipse cx="1318" cy="640" rx="13" ry="17" fill="#f0c24b" />
      <ellipse cx="1372" cy="640" rx="13" ry="17" fill="#f0c24b" />
      <path d="M1318 626v28M1372 626v28" stroke="#140819" strokeWidth="6" />
    </svg>
  );
}
