package app.scribe.account;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.repository.Repository;

/** Only what is needed. Spring writes the code for both methods. */
interface UserRepository extends Repository<User, UUID> {

	Optional<User> findByAuthId(String authId);

	User save(User user);
}
