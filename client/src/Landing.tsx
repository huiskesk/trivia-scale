import { Brand, Sky } from './ui';

/** The start page at "/": points to the TV screen and the phone screen. */
export function Landing() {
  return (
    <main className="landing">
      <Sky />
      <h1>
        <Brand />
      </h1>
      <p>A trivia party game for one room. The TV shows the game, and everyone plays on their own phone.</p>
      <div className="landing-links">
        <a className="btn btn-primary btn-big" href="/host">
          Open the TV screen
        </a>
        <a className="btn btn-big" href="/play">
          Join on this phone
        </a>
      </div>
      <p className="muted">
        Open the TV screen on the computer connected to the TV. Players scan the QR code it shows with their phone's camera.
      </p>
    </main>
  );
}
