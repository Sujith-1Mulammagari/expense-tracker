package com.expensetracker.service;

import com.expensetracker.dto.AuthRequest;
import com.expensetracker.dto.AuthResponse;
import com.expensetracker.dto.LoginRequest;
import com.expensetracker.entity.User;
import com.expensetracker.exception.ApiException;
import com.expensetracker.repository.UserRepository;
import com.expensetracker.security.JwtService;
import java.util.Locale;
import java.util.Optional;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    static final String USER_NOT_FOUND_CODE = "USER_NOT_FOUND";
    static final String USER_NOT_FOUND_MESSAGE = "No user registered with this email.";
    static final String WRONG_PASSWORD_CODE = "WRONG_PASSWORD";
    static final String WRONG_PASSWORD_MESSAGE = "Incorrect password.";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final String dummyHash;

    public AuthService(
        UserRepository userRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        // Used when the email is not found so timing stays similar to a wrong-password check.
        this.dummyHash = passwordEncoder.encode("timing-protection-placeholder");
    }

    @Transactional
    public AuthResponse register(AuthRequest request) {
        String email = normalizeEmail(request.email());
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        String passwordHash = passwordEncoder.encode(request.password());
        User user = new User(email, passwordHash);
        try {
            user = userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        String token = jwtService.generateToken(user);
        return new AuthResponse(token, user.getEmail(), jwtService.getExpirationSeconds());
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);

        if (userOpt.isEmpty()) {
            passwordEncoder.matches(request.password(), dummyHash);
            throw new ApiException(HttpStatus.UNAUTHORIZED, USER_NOT_FOUND_MESSAGE, USER_NOT_FOUND_CODE);
        }

        User user = userOpt.get();
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, WRONG_PASSWORD_MESSAGE, WRONG_PASSWORD_CODE);
        }

        String token = jwtService.generateToken(user);
        return new AuthResponse(token, user.getEmail(), jwtService.getExpirationSeconds());
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
