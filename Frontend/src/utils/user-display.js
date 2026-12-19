/** First letter of the user's name for avatars ("V" when unknown). */
export const getInitial = (user) => (user?.name ? user.name.trim().charAt(0).toUpperCase() : "V");
