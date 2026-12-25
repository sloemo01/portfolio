import { useCallback, useEffect, useRef, useState } from 'react'

/* ------------------------------------------------------------------ */
/*  Pen slider — Figma node 1:80 (horizontal)                         */
/*  Track 693.849x156 rx78, gradient #E7E7E7->#0066FF (200deg),        */
/*  stroke #B1D0FF, shadow dy14/blur16.6/11%.                          */
/*  Chevrons #C5DCFF on the track right.                               */
/*  Handle 214.75x130 rx65, white->#B9D5FF, stroke #CCE0FF 4px,       */
/*  shadow dy4/blur2/9%, pen icon #106AF2 inside.                      */
/*  Physics: rubber-band stretch in BOTH axes — over-drag left/right   */
/*  stretches horizontally, dragging up/down stretches vertically,     */
/*  everything springs back with a bounce on release.                  */
/* ------------------------------------------------------------------ */

const TRACK_W = 693.849
const TRACK_H = 156
const HANDLE_W = 214.75
const HANDLE_H = 130
// Concentric caps: handle rx 65 vs track rx 78 => uniform 13px inset
const INSET = 13

// Pen icon paths, verbatim from the Figma export (viewBox 760.249 x 222.4)
const ICON_PATHS = [
  'M155.512 57.3282C155.512 55.6721 156.855 54.3295 158.511 54.3295H167.694C169.35 54.3295 170.693 55.6721 170.693 57.3282V65.8944C170.693 67.5505 169.35 68.8931 167.694 68.8931H158.511C156.855 68.8931 155.512 67.5505 155.512 65.8944V57.3282Z',
  'M228.507 61.6113C228.507 65.5962 225.277 68.8266 221.292 68.8266C217.307 68.8266 214.077 65.5962 214.077 61.6113C214.077 57.6264 217.307 54.396 221.292 54.396C225.277 54.396 228.507 57.6264 228.507 61.6113Z',
  'M200.988 101.846C200.988 100.19 202.33 98.8478 203.986 98.8478H211.078C212.734 98.8478 214.077 100.19 214.077 101.846V108.406C214.077 110.062 212.734 111.405 211.078 111.405H203.986C202.33 111.405 200.988 110.062 200.988 108.406V101.846Z',
  'M112.258 101.846C112.258 100.19 113.6 98.8478 115.256 98.8478H122.348C124.004 98.8478 125.347 100.19 125.347 101.846V108.406C125.347 110.062 124.004 111.405 122.348 111.405H115.256C113.6 111.405 112.258 110.062 112.258 108.406V101.846Z',
  'M112.258 61.6113C112.258 65.5962 109.027 68.8266 105.043 68.8266C101.058 68.8266 97.8273 65.5962 97.8273 61.6113C97.8273 57.6264 101.058 54.396 105.043 54.396C109.027 54.396 112.258 57.6264 112.258 61.6113Z',
  'M220.231 59.7444V62.1808H107.506V59.7444H220.231Z',
  'M163.234 60.8021C175.133 60.8021 183.997 63.5533 190.581 67.754C197.162 71.9534 201.386 77.5515 204.089 83.1228C206.787 88.6859 207.974 94.2331 208.489 98.3775C208.747 100.453 208.838 102.185 208.864 103.404C208.877 104.013 208.874 104.494 208.867 104.827C208.864 104.993 208.859 105.122 208.856 105.211C208.854 105.256 208.853 105.291 208.851 105.315C208.851 105.327 208.85 105.337 208.85 105.344C208.85 105.347 208.85 105.35 208.85 105.352C208.85 105.353 208.849 105.354 208.849 105.355C208.849 105.356 208.849 105.357 207.633 105.288C206.448 105.222 206.418 105.221 206.417 105.221C206.417 105.221 206.417 105.221 206.417 105.221C206.417 105.221 206.417 105.219 206.417 105.218C206.417 105.214 206.417 105.208 206.418 105.199C206.419 105.182 206.42 105.155 206.421 105.117C206.424 105.043 206.428 104.929 206.431 104.778C206.437 104.477 206.44 104.029 206.428 103.455C206.403 102.307 206.318 100.659 206.071 98.6781C205.578 94.7098 204.445 89.4399 201.896 84.186C199.352 78.9402 195.403 73.7212 189.27 69.8079C183.139 65.8958 174.747 63.2385 163.234 63.2385C151.722 63.2385 143.275 65.8957 137.063 69.8115C130.849 73.7289 126.796 78.9531 124.149 84.2028C121.499 89.46 120.265 94.7321 119.695 98.7008C119.411 100.682 119.294 102.331 119.247 103.479C119.224 104.052 119.219 104.5 119.219 104.802C119.219 104.952 119.221 105.066 119.222 105.141C119.223 105.178 119.224 105.205 119.224 105.223C119.224 105.231 119.225 105.237 119.225 105.241V105.244C119.224 105.244 119.187 105.245 118.007 105.288C116.79 105.333 116.79 105.333 116.79 105.332C116.79 105.331 116.79 105.33 116.79 105.329C116.79 105.327 116.79 105.324 116.79 105.32C116.789 105.313 116.789 105.304 116.789 105.292C116.788 105.267 116.787 105.233 116.786 105.188C116.785 105.099 116.783 104.97 116.783 104.804C116.782 104.471 116.788 103.989 116.813 103.38C116.862 102.162 116.986 100.43 117.284 98.3548C117.878 94.2107 119.171 88.6658 121.974 83.1059C124.781 77.5385 129.108 71.9458 135.764 67.7503C142.422 63.5534 151.334 60.8021 163.234 60.8021Z',
  'M148.797 136.257C148.797 134.151 150.505 132.444 152.611 132.444H173.765C175.871 132.444 177.579 134.151 177.579 136.257C177.579 138.363 175.871 140.07 173.765 140.07H152.611C150.505 140.07 148.797 138.363 148.797 136.257Z',
  'M143.908 107.458L159.641 76.9391C160.091 76.0658 161.411 76.386 161.411 77.3685V100.684C161.411 101.086 161.154 101.446 160.796 101.628C159.676 102.2 157.418 103.744 157.418 106.902C157.418 111.101 160.592 112.697 163.116 112.697C165.64 112.697 168.771 111.118 168.771 106.902C168.771 103.715 166.345 102.178 165.161 101.617C164.79 101.442 164.525 101.078 164.525 100.668V77.3347C164.525 76.3542 165.84 76.0323 166.293 76.902L182.205 107.464C182.349 107.741 182.345 108.073 182.197 108.347C177.196 117.652 174.891 124.741 173.596 129.522C173.484 129.933 173.113 130.217 172.688 130.217H153.14C152.695 130.217 152.313 129.906 152.214 129.473C150.722 122.945 146.833 113.665 143.921 108.346C143.769 108.07 143.764 107.738 143.908 107.458Z',
]

const ICON_VIEWBOX = '97.8 54.3 130.7 85.8'

// Track chevrons, verbatim from the Figma export (Vector 1-3 (Stroke) — filled shapes)
const CHEVRON_PATHS = [
  'M348.965 97.5956L306.995 144.318L297.323 135.631L331.555 97.5223L297.288 58.7284L307.03 50.1229L348.965 97.5956Z',
  'M413.291 97.5956L371.32 144.318L361.648 135.631L395.88 97.5223L361.613 58.7284L371.355 50.1229L413.291 97.5956Z',
  'M477.616 97.5956L435.645 144.318L425.973 135.631L460.206 97.5223L425.938 58.7284L435.681 50.1229L477.616 97.5956Z',
]

// "Slide to design" — 13 outlined glyph paths, verbatim from the Figma
// export (group "Slide to design", fill #F8F4F4, bbox x 198.66..576.24,
// y 0..53.33). Rendered dark on the light background for contrast.
const TEXT_PATHS = [
  'M215.519 41.7196C210.632 41.7196 206.724 40.5545 203.792 38.2242C200.86 35.8939 199.15 32.5676 198.662 28.2453H204.468C204.807 31.0642 205.934 33.2066 207.851 34.6724C209.768 36.1382 212.361 36.8711 215.631 36.8711C218.375 36.8711 220.442 36.3637 221.833 35.3489C223.261 34.3341 223.975 32.8871 223.975 31.0078C223.975 29.3165 223.505 27.9822 222.566 27.005C221.626 25.9902 220.142 25.1633 218.112 24.5244L211.065 22.2693C207.456 21.1041 204.807 19.6383 203.115 17.8718C201.424 16.1053 200.578 13.869 200.578 11.1628C200.578 8.87012 201.142 6.89689 202.27 5.24314C203.435 3.58939 205.051 2.31149 207.118 1.40945C209.223 0.469815 211.666 0 214.447 0C218.732 0 222.152 1.08997 224.708 3.26992C227.302 5.41227 228.786 8.4003 229.162 12.234H223.355C222.904 9.6782 221.927 7.81773 220.423 6.65259C218.92 5.44986 216.853 4.8485 214.222 4.8485C211.741 4.8485 209.806 5.33711 208.415 6.31432C207.024 7.29154 206.329 8.6634 206.329 10.4299C206.329 11.8581 206.78 13.0609 207.682 14.0381C208.622 14.9777 210.163 15.7858 212.305 16.4623L219.691 18.8302C223.111 19.9202 225.629 21.4048 227.245 23.2841C228.899 25.1633 229.726 27.5312 229.726 30.3877C229.726 33.9959 228.485 36.796 226.005 38.788C223.524 40.7424 220.029 41.7196 215.519 41.7196Z',
  'M235.874 41.2122V0.620156H241.737V41.2122H235.874Z',
  'M249.968 41.2122V12.4595H255.831V41.2122H249.968ZM249.686 6.82172V0.225509H256.17V6.82172H249.686Z',
  'M284.644 41.2122V34.616L285.208 34.7852C284.607 36.9275 283.367 38.6376 281.487 39.9155C279.608 41.1559 277.353 41.776 274.722 41.776C272.129 41.776 269.855 41.1559 267.9 39.9155C265.983 38.6752 264.48 36.9463 263.39 34.7288C262.338 32.5112 261.811 29.9179 261.811 26.9486C261.811 23.9418 262.356 21.3108 263.446 19.0557C264.536 16.8006 266.059 15.0529 268.013 13.8126C269.967 12.5723 272.26 11.9521 274.891 11.9521C277.635 11.9521 279.89 12.6099 281.656 13.9253C283.46 15.2032 284.644 17.0073 285.208 19.3376L284.419 19.4504V0.620156H290.226V41.2122H284.644ZM276.188 36.8711C278.781 36.8711 280.83 35.9879 282.333 34.2214C283.836 32.4173 284.588 29.9367 284.588 26.7795C284.588 23.6975 283.818 21.2733 282.277 19.5067C280.773 17.7027 278.725 16.8006 276.131 16.8006C273.576 16.8006 271.546 17.7027 270.043 19.5067C268.577 21.2733 267.844 23.7539 267.844 26.9486C267.844 30.0682 268.577 32.5112 270.043 34.2778C271.546 36.0067 273.594 36.8711 276.188 36.8711Z',
  'M310.876 41.776C307.982 41.776 305.426 41.1371 303.209 39.8592C301.029 38.5813 299.319 36.8148 298.078 34.5596C296.838 32.3045 296.218 29.7111 296.218 26.7795C296.218 23.8103 296.819 21.2169 298.022 18.9993C299.262 16.7442 300.991 14.9965 303.209 13.7562C305.426 12.5159 307.963 11.8957 310.82 11.8957C313.601 11.8957 316.006 12.4971 318.036 13.6998C320.103 14.865 321.682 16.4999 322.772 18.6047C323.899 20.7095 324.463 23.2089 324.463 26.103C324.463 26.554 324.444 26.9862 324.407 27.3997C324.407 27.7755 324.369 28.1702 324.294 28.5836H300.164V24.1861H320.178L318.713 25.9338C318.713 22.8518 318.017 20.5028 316.627 18.8866C315.236 17.2704 313.3 16.4623 310.82 16.4623C308.151 16.4623 306.027 17.3832 304.449 19.2249C302.908 21.029 302.137 23.5472 302.137 26.7795C302.137 30.0494 302.908 32.6052 304.449 34.4469C306.027 36.2886 308.207 37.2094 310.989 37.2094C312.68 37.2094 314.146 36.8711 315.386 36.1946C316.627 35.4805 317.547 34.4469 318.149 33.0938H323.674C322.734 35.8 321.137 37.9235 318.882 39.4645C316.664 41.0055 313.996 41.776 310.876 41.776Z',
  'M353.816 41.776C350.471 41.776 348.009 41.0055 346.431 39.4645C344.89 37.8859 344.119 35.5744 344.119 32.53V5.8633L349.926 3.66456V32.5864C349.926 34.0898 350.321 35.1986 351.11 35.9127C351.899 36.6268 353.177 36.9839 354.944 36.9839C355.62 36.9839 356.222 36.9275 356.748 36.8148C357.274 36.702 357.725 36.5705 358.101 36.4201V41.1559C357.687 41.3438 357.105 41.4941 356.353 41.6069C355.601 41.7196 354.756 41.776 353.816 41.776ZM338.369 17.1389V12.4595H358.101V17.1389H338.369Z',
  'M375.405 41.776C372.473 41.776 369.899 41.1371 367.681 39.8592C365.464 38.5437 363.735 36.7584 362.494 34.5033C361.254 32.2106 360.634 29.6172 360.634 26.7231C360.634 23.7915 361.254 21.2169 362.494 18.9993C363.772 16.7818 365.501 15.0529 367.681 13.8126C369.899 12.5347 372.473 11.8957 375.405 11.8957C378.374 11.8957 380.968 12.5347 383.185 13.8126C385.403 15.0529 387.113 16.7818 388.315 18.9993C389.556 21.2169 390.176 23.7915 390.176 26.7231C390.176 29.6172 389.556 32.2106 388.315 34.5033C387.113 36.7584 385.403 38.5437 383.185 39.8592C380.968 41.1371 378.374 41.776 375.405 41.776ZM375.405 36.9839C377.171 36.9839 378.694 36.5517 379.972 35.6872C381.287 34.8227 382.321 33.62 383.072 32.079C383.824 30.538 384.2 28.7339 384.2 26.6667C384.2 23.5847 383.373 21.1605 381.719 19.394C380.103 17.5899 377.998 16.6879 375.405 16.6879C372.849 16.6879 370.744 17.5899 369.091 19.394C367.474 21.1981 366.666 23.6223 366.666 26.6667C366.666 28.7339 367.023 30.538 367.738 32.079C368.489 33.62 369.523 34.8227 370.838 35.6872C372.191 36.5517 373.714 36.9839 375.405 36.9839Z',
  'M428.067 41.2122V34.616L428.63 34.7852C428.029 36.9275 426.789 38.6376 424.91 39.9155C423.03 41.1559 420.775 41.776 418.144 41.776C415.551 41.776 413.277 41.1559 411.322 39.9155C409.406 38.6752 407.902 36.9463 406.812 34.7288C405.76 32.5112 405.234 29.9179 405.234 26.9486C405.234 23.9418 405.779 21.3108 406.869 19.0557C407.959 16.8006 409.481 15.0529 411.435 13.8126C413.39 12.5723 415.682 11.9521 418.313 11.9521C421.057 11.9521 423.312 12.6099 425.079 13.9253C426.883 15.2032 428.067 17.0073 428.63 19.3376L427.841 19.4504V0.620156H433.648V41.2122H428.067ZM419.61 36.8711C422.203 36.8711 424.252 35.9879 425.755 34.2214C427.259 32.4173 428.01 29.9367 428.01 26.7795C428.01 23.6975 427.24 21.2733 425.699 19.5067C424.195 17.7027 422.147 16.8006 419.554 16.8006C416.998 16.8006 414.968 17.7027 413.465 19.5067C411.999 21.2733 411.266 23.7539 411.266 26.9486C411.266 30.0682 411.999 32.5112 413.465 34.2778C414.968 36.0067 417.017 36.8711 419.61 36.8711Z',
  'M454.298 41.776C451.404 41.776 448.848 41.1371 446.631 39.8592C444.451 38.5813 442.741 36.8148 441.5 34.5596C440.26 32.3045 439.64 29.7111 439.64 26.7795C439.64 23.8103 440.241 21.2169 441.444 18.9993C442.684 16.7442 444.413 14.9965 446.631 13.7562C448.848 12.5159 451.385 11.8957 454.242 11.8957C457.023 11.8957 459.429 12.4971 461.458 13.6998C463.525 14.865 465.104 16.4999 466.194 18.6047C467.322 20.7095 467.885 23.2089 467.885 26.103C467.885 26.554 467.867 26.9862 467.829 27.3997C467.829 27.7755 467.791 28.1702 467.716 28.5836H443.586V24.1861H463.601L462.135 25.9338C462.135 22.8518 461.439 20.5028 460.049 18.8866C458.658 17.2704 456.722 16.4623 454.242 16.4623C451.573 16.4623 449.45 17.3832 447.871 19.2249C446.33 21.029 445.56 23.5472 445.56 26.7795C445.56 30.0494 446.33 32.6052 447.871 34.4469C449.45 36.2886 451.63 37.2094 454.411 37.2094C456.102 37.2094 457.568 36.8711 458.808 36.1946C460.049 35.4805 460.97 34.4469 461.571 33.0938H467.096C466.156 35.8 464.559 37.9235 462.304 39.4645C460.086 41.0055 457.418 41.776 454.298 41.776Z',
  'M484.367 41.776C480.608 41.776 477.62 40.9491 475.403 39.2954C473.185 37.6416 471.926 35.3114 471.625 32.3045H477.037C477.301 33.9583 478.052 35.2362 479.293 36.1382C480.57 37.0027 482.299 37.4349 484.479 37.4349C486.396 37.4349 487.862 37.0966 488.877 36.4201C489.892 35.7436 490.399 34.7852 490.399 33.5448C490.399 32.6428 490.098 31.8911 489.497 31.2897C488.933 30.6508 487.806 30.1246 486.114 29.7111L481.491 28.64C478.597 27.9258 476.436 26.8735 475.008 25.4828C473.617 24.0546 472.922 22.3069 472.922 20.2397C472.922 17.6463 473.88 15.6167 475.797 14.1508C477.752 12.6474 480.42 11.8957 483.803 11.8957C487.148 11.8957 489.835 12.6474 491.865 14.1508C493.932 15.6543 495.097 17.759 495.36 20.4652H489.948C489.722 19.1121 489.065 18.0785 487.975 17.3644C486.922 16.6127 485.475 16.2368 483.634 16.2368C481.905 16.2368 480.57 16.5563 479.631 17.1953C478.729 17.7966 478.278 18.6423 478.278 19.7323C478.278 20.6343 478.616 21.386 479.293 21.9874C480.007 22.5887 481.172 23.0961 482.788 23.5096L487.524 24.6935C490.267 25.37 492.335 26.4788 493.725 28.0198C495.116 29.5232 495.811 31.3461 495.811 33.4885C495.811 36.0818 494.796 38.1115 492.767 39.5773C490.775 41.0431 487.975 41.776 484.367 41.776Z',
  'M501.521 41.2122V12.4595H507.385V41.2122H501.521ZM501.239 6.82172V0.225509H507.723V6.82172H501.239Z',
  'M527.516 53.3335C523.907 53.3335 520.919 52.5066 518.551 50.8529C516.221 49.2367 514.812 47.0755 514.323 44.3694H519.848C520.224 45.6097 521.051 46.5869 522.329 47.301C523.644 48.0152 525.392 48.3722 527.572 48.3722C530.391 48.3722 532.496 47.6769 533.886 46.2862C535.277 44.8956 535.972 42.8284 535.972 40.0847V33.8831L536.48 33.9959C535.916 36.1758 534.694 37.9047 532.815 39.1826C530.936 40.4229 528.681 41.0431 526.05 41.0431C523.531 41.0431 521.314 40.4417 519.397 39.239C517.48 38.0363 515.996 36.3637 514.943 34.2214C513.891 32.0414 513.365 29.5044 513.365 26.6104C513.365 23.6787 513.91 21.1041 515 18.8866C516.09 16.6691 517.612 14.9589 519.566 13.7562C521.558 12.5535 523.87 11.9521 526.501 11.9521C529.207 11.9521 531.443 12.6099 533.21 13.9253C535.014 15.2032 536.16 17.0261 536.649 19.394L536.198 19.4504V12.4595H541.779V40.0283C541.779 44.1627 540.501 47.4138 537.945 49.7817C535.427 52.1495 531.951 53.3335 527.516 53.3335ZM527.797 36.3074C530.316 36.3074 532.326 35.4241 533.83 33.6576C535.371 31.8911 536.141 29.4668 536.141 26.3849C536.141 23.378 535.371 21.0102 533.83 19.2812C532.326 17.5523 530.297 16.6879 527.741 16.6879C525.185 16.6879 523.156 17.5711 521.652 19.3376C520.149 21.0665 519.397 23.472 519.397 26.554C519.397 29.5608 520.149 31.9475 521.652 33.714C523.193 35.4429 525.242 36.3074 527.797 36.3074Z',
  'M550.026 41.2122V12.4595H555.608V19.2249H555.889V41.2122H550.026ZM570.435 41.2122V22.7203C570.435 20.7283 569.928 19.2437 568.913 18.2664C567.935 17.2892 566.47 16.8006 564.515 16.8006C562.824 16.8006 561.321 17.1765 560.005 17.9282C558.727 18.6799 557.712 19.7135 556.961 21.029C556.246 22.3444 555.889 23.9042 555.889 25.7083L555.157 18.8302C556.096 16.6879 557.543 14.9965 559.498 13.7562C561.452 12.5159 563.726 11.8957 566.319 11.8957C569.401 11.8957 571.826 12.7602 573.592 14.4891C575.359 16.218 576.242 18.5107 576.242 21.3672V41.2122H570.435Z',
]

const TEXT_VIEWBOX = '198.6 0 377.6 53.4'

export function PenIcon({ size = 20 }) {
  return (
    <svg
      className="ps-pen-icon"
      viewBox={ICON_VIEWBOX}
      fill="#106AF2"
      width={size}
      height={size * (85.8 / 130.7)}
      aria-hidden="true"
      focusable="false"
    >
      {ICON_PATHS.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

export function TrackChevrons() {
  return (
    <svg
      className="ps-track-chevrons"
      viewBox="297 50 181 94.5"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {CHEVRON_PATHS.map((d, i) => (
        <path key={i} d={d} fill="#C5DCFF" />
      ))}
    </svg>
  )
}

export function SlideToDesign({ static: isStatic = false }) {
  return (
    <svg
      className="ps-slide-text"
      viewBox={TEXT_VIEWBOX}
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Shimmer gradient applied DIRECTLY to the letterform paths —
            no rect, no clipPath, so nothing can ever paint outside the
            text. The band sweeps left -> right via SMIL on x1/x2. */}
        <linearGradient
          id="psShimmerGrad"
          gradientUnits="userSpaceOnUse"
          x1="78.6"
          y1="0"
          x2="198.6"
          y2="0"
        >
          {isStatic ? null : (
            <>
              <animate
                attributeName="x1"
                values="78.6; 576.2; 576.2"
                keyTimes="0; 0.6; 1"
                dur="2.4s"
                repeatCount="indefinite"
                calcMode="spline"
                keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
              />
              <animate
                attributeName="x2"
                values="198.6; 696.2; 696.2"
                keyTimes="0; 0.6; 1"
                dur="2.4s"
                repeatCount="indefinite"
                calcMode="spline"
                keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
              />
            </>
          )}
          <stop offset="0" stopColor="#8BADF8" stopOpacity="0" />
          <stop offset="0.5" stopColor="#8BADF8" stopOpacity="0.9" />
          <stop offset="1" stopColor="#8BADF8" stopOpacity="0" />
        </linearGradient>
      </defs>
      {TEXT_PATHS.map((d, i) => (
        <path key={i} d={d} fill="#BFD1F8" />
      ))}
      {TEXT_PATHS.map((d, i) => (
        <path key={i} d={d} fill="url(#psShimmerGrad)" />
      ))}
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/*  Slider                                                             */
/* ------------------------------------------------------------------ */

// onSlide(value) is told about every move, onBounce() about letting go while stretched
export default function PenSlider({ onSlide, onBounce }) {
  const [value, setValue] = useState(0) // 0..100
  const [smooth, setSmooth] = useState(false) // glide animation on click-jump
  const [stretchX, setStretchX] = useState(0) // -1..1 horizontal pull
  const [stretchY, setStretchY] = useState(0) // -1..1 vertical jiggle
  const trackRef = useRef(null)
  const shellRef = useRef(null) // unscaled coordinate anchor
  const dragging = useRef(false)
  const raf = useRef(0)
  const springRaf = useRef(0)
  const downInfo = useRef(null) // { x, y, onHandle, t }
  const grabValueOffset = useRef(null) // value-units offset, cursor vs handle
  const movedRef = useRef(false) // pointer moved > threshold at any point
  const stretchRef = useRef({ x: 0, y: 0 }) // mirror for the spring sim
  const activePointer = useRef(null) // pointerId of the current drag

  const setStretchBoth = (x, y) => {
    stretchRef.current = { x, y }
    setStretchX(x)
    setStretchY(y)
  }

  // Rubber band: asymptotic resistance past the edge (d = px past limit)
  const rubber = (d) => 1 - 1 / (1 + d / 50)
  // Vertical jiggle: steeper curve so up/down movement stretches more
  const rubberY = (d) => 1 - 1 / (1 + d / 40)

  // Spring back with a bounce (mass-spring-damper), both axes together
  const startSpring = (from) => {
    cancelAnimationFrame(springRaf.current)
    let sx = from.x
    let sy = from.y
    let vx = 0
    let vy = 0
    let last = performance.now()
    const K = 180
    const C = 9
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      vx += (-K * sx - C * vx) * dt
      vy += (-K * sy - C * vy) * dt
      sx += vx * dt
      sy += vy * dt
      setStretchBoth(sx, sy)
      if (
        Math.abs(sx) < 0.004 &&
        Math.abs(sy) < 0.004 &&
        Math.abs(vx) < 0.02 &&
        Math.abs(vy) < 0.02
      ) {
        setStretchBoth(0, 0)
        return
      }
      springRaf.current = requestAnimationFrame(step)
    }
    springRaf.current = requestAnimationFrame(step)
  }

  const valueToLeft = (v) =>
    `${((INSET + (v / 100) * (TRACK_W - HANDLE_W - 2 * INSET)) / TRACK_W) * 100}%`

  // Unclamped value from cursor x, measured against the unscaled shell so
  // the mapping never shifts while the track is stretched.
  const rawValueFromClientX = useCallback((clientX) => {
    const shell = shellRef.current
    if (!shell) return 0
    const rect = shell.getBoundingClientRect()
    const scale = rect.width / TRACK_W
    const usable = (TRACK_W - HANDLE_W - 2 * INSET) * scale
    return ((clientX - rect.left - INSET * scale) / usable) * 100
  }, [])

  // Press-and-slide: press anywhere on the track, then slide.
  // Grabbing the handle keeps it stuck to the cursor at the grab point.
  // A plain click on the handle (no movement) glides it to the end / back.
  const onPointerDown = useCallback(
    (e) => {
      e.preventDefault()
      dragging.current = true
      setSmooth(false) // drags track the pointer 1:1, no easing
      cancelAnimationFrame(springRaf.current)
      setStretchBoth(0, 0)
      const onHandle = e.target.closest('.ps-handle') != null
      downInfo.current = { x: e.clientX, y: e.clientY, onHandle, t: performance.now() }
      movedRef.current = false
      activePointer.current = e.pointerId
      // Grab offset in value units, measured from the handle's ACTUAL
      // rendered position (not state `value`, which can be stale mid-
      // glide or mid-bounce). Measured against the unscaled shell so
      // stretch scaling never shifts the mapping.
      if (onHandle) {
        const track = trackRef.current
        const shell = shellRef.current
        const handleEl = track?.querySelector('.ps-handle')
        if (handleEl && shell) {
          const shellRect = shell.getBoundingClientRect()
          const scale = shellRect.width / TRACK_W
          const handleLeftRendered = handleEl.getBoundingClientRect().left - shellRect.left
          const handleValue =
            ((handleLeftRendered / scale - INSET) /
              (TRACK_W - HANDLE_W - 2 * INSET)) *
            100
          grabValueOffset.current = handleValue - rawValueFromClientX(e.clientX)
        } else {
          grabValueOffset.current = null
        }
      } else {
        grabValueOffset.current = null
      }
      e.currentTarget.setPointerCapture?.(e.pointerId)
    },
    [rawValueFromClientX]
  )

  const onPointerMove = useCallback(
    (e) => {
      // Only moves belonging to the active press drive the slider.
      // A stale dragging state (lost pointerup) must NOT let hover
      // moves drag the handle — that was the "sticks to my mouse" bug.
      if (!dragging.current || e.pointerId !== activePointer.current) return
      if (!downInfo.current) return
      // Any real movement makes this a drag, not a click — even if the
      // pointer ends up back where it started (net displacement ~0).
      if (Math.abs(e.clientX - downInfo.current.x) > 6) {
        movedRef.current = true
      }
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(() => {
        if (!downInfo.current) return      // let go before this frame came
        const shell = shellRef.current
        const shellRect = shell.getBoundingClientRect()
        const scale = shellRect.width / TRACK_W
        // Horizontal: value + rubber-band stretch past the edges
        const v = rawValueFromClientX(e.clientX) + (grabValueOffset.current ?? 0)
        const usable = TRACK_W - HANDLE_W - 2 * INSET
        let sx = 0
        if (v < 0) {
          sx = -rubber((-v / 100) * usable)
          setValue(0)
        } else if (v > 100) {
          sx = rubber(((v - 100) / 100) * usable)
          setValue(100)
        } else {
          setValue((prev) => (Math.abs(prev - v) < 0.01 ? prev : v))
        }
        // Vertical: jiggle — cursor displacement up/down from the press
        // point stretches the whole slider vertically (rubber band).
        const dy = (e.clientY - downInfo.current.y) / scale
        const sy = rubberY(Math.abs(dy)) * Math.sign(dy)
        setStretchBoth(sx, sy)
      })
    },
    [rawValueFromClientX]
  )

  const endDrag = useCallback(
    (e) => {
      // Idempotent: a lost-then-recovered up (window listener + track
      // listener) must not run the toggle logic twice.
      if (!dragging.current) return
      dragging.current = false
      activePointer.current = null
      try {
        e.currentTarget?.releasePointerCapture?.(e.pointerId)
      } catch {
        /* capture may already be gone */
      }
      const info = downInfo.current
      downInfo.current = null
      const stretched =
        Math.abs(stretchRef.current.x) > 0.01 || Math.abs(stretchRef.current.y) > 0.01
      const quick = info && performance.now() - info.t < 250
      // True click: no movement AND short press (< 250ms) AND no stretch.
      if (info && info.onHandle && !movedRef.current && !stretched && quick) {
        setSmooth(true)
        setValue((v) => (v >= 100 ? 0 : 100))
      }
      // Let go while stretched => spring back with a bounce
      if (stretched) {
        onBounce?.()
        startSpring(stretchRef.current)
      }
    },
    [value, onBounce]
  )

  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    onSlide?.(value)
  }, [value, onSlide])

  const onKeyDown = useCallback((e) => {
    const step = e.shiftKey ? 10 : 1
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault()
      setValue((v) => Math.min(100, v + step))
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault()
      setValue((v) => Math.max(0, v - step))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setValue(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setValue(100)
    }
  }, [])

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      cancelAnimationFrame(springRaf.current)
    },
    []
  )

  // Safety net: if the pointer is released anywhere outside the track
  // (dragged past the pane edge, released over another window), the
  // track never sees the pointerup. End the drag from the window level
  // so the slider can't get stuck in a stale dragging state.
  useEffect(() => {
    const onWindowUp = (e) => {
      if (dragging.current) {
        endDrag({ currentTarget: null, pointerId: e.pointerId, clientX: e.clientX })
      }
    }
    const onBlur = () => {
      if (dragging.current) {
        endDrag({ currentTarget: null, pointerId: null, clientX: 0 })
      }
    }
    window.addEventListener('pointerup', onWindowUp)
    window.addEventListener('pointercancel', onWindowUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointerup', onWindowUp)
      window.removeEventListener('pointercancel', onWindowUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [endDrag])

  const handleLeft = valueToLeft(value)
  const sx = stretchX
  const sy = stretchY
  // Stretch origins: horizontal anchored at the pushed edge, vertical
  // anchored at the handle's center so it jiggles around the grab point
  const xOrigin = sx < 0 ? '100% 50%' : '0% 50%'
  const handleCenterPct = ((parseFloat(handleLeft) + (HANDLE_W / TRACK_W) * 50) / 100) * 100
  const yOrigin = `${handleCenterPct}% 50%`
  const trackScaleX = 1 + 0.05 * Math.abs(sx)
  const trackScaleY = 1 + 0.08 * Math.abs(sy)
  const handleScaleX = 1 + 0.12 * Math.abs(sx)
  const handleScaleY = 1 + 0.2 * Math.abs(sy)

  return (
    <div className="ps-stage">
      <div className={`ps-slider-wrap${smooth ? ' smooth' : ''}`}>
        <div
          className="ps-slide-text-wrap"
          style={{ opacity: Math.max(0, 1 - value / 100) }}
        >
          <SlideToDesign />
        </div>
        <div ref={shellRef} className="ps-shell">
          <div
            ref={trackRef}
            className={`ps-track${smooth ? ' smooth' : ''}`}
            style={{
              '--value': value,
              transform: `scaleX(${trackScaleX}) scaleY(${trackScaleY})`,
              transformOrigin: `${xOrigin.split(' ')[0]} ${yOrigin.split(' ')[1]}`,
            }}
            role="slider"
            aria-label="Pen width"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(value)}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
          >
            <div
              className="ps-chevron-fade"
              style={{ opacity: Math.max(0, 1 - value / 100) }}
            >
              <TrackChevrons />
            </div>
            <div
              className={`ps-handle${smooth ? ' smooth' : ''}`}
              style={{
                left: handleLeft,
                transform: `translateY(-50%) scaleX(${handleScaleX}) scaleY(${handleScaleY})`,
                transformOrigin: `${xOrigin.split(' ')[0]} ${yOrigin.split(' ')[1]}`,
              }}
            >
              <PenIcon size={130} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
