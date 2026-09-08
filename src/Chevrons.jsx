export default function Chevrons({ size = 22 }) {
  return (
    <svg
      width={size}
      height={size * (208.518 / 139.012)}
      viewBox="0 0 139.012 208.518"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="fig-chevrons"
    >
      <path
        className="fig-chev"
        d="M139.012 11.3145L69.5059 80.8203L0 11.3145L11.3145 0L69.5059 58.1924L127.698 0L139.012 11.3145Z"
        fill="currentColor"
      />
      <path
        className="fig-chev"
        d="M139.012 75.1635L69.5059 144.669L0 75.1635L11.3145 63.849L69.5059 122.041L127.698 63.849L139.012 75.1635Z"
        fill="currentColor"
      />
      <path
        className="fig-chev"
        d="M139.012 139.013L69.5059 208.518L0 139.013L11.3145 127.698L69.5059 185.89L127.698 127.698L139.012 139.013Z"
        fill="currentColor"
      />
    </svg>
  )
}
