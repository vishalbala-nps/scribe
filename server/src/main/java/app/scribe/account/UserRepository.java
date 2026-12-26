package app.scribe.account;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/**
 * Only what is needed. Spring writes the code for these methods. "id" is always the
 * ID from the token of the person who is asking.
 */
interface UserRepository extends Repository<User, UUID> {

	Optional<User> findByAuthId(String authId);

	Optional<User> findById(UUID id);

	boolean existsById(UUID id);

	User save(User user);

	@Modifying
	@Query("delete from User u where u.id = :id")
	void delete(UUID id);
}
