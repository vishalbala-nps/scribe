package app.scribe.common;

/** For every text that comes from a request and goes to the database. */
public final class Texts {

	private Texts() {
	}

	/**
	 * Leaves out the character with the number 0. It is invisible, no keyboard can type
	 * it, and PostgreSQL refuses to store it. Null stays null.
	 */
	public static String storable(String text) {
		return text == null ? null : text.replace("\0", "");
	}
}
