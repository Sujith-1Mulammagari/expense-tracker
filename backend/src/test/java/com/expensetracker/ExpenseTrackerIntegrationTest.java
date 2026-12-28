package com.expensetracker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.expensetracker.entity.User;
import com.expensetracker.repository.ExpenseRepository;
import com.expensetracker.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Map;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ExpenseTrackerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ExpenseRepository expenseRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Value("${app.jwt.secret}")
    private String jwtSecret;

    @BeforeEach
    void cleanDatabase() {
        expenseRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void usersCannotSeeEditOrDeleteEachOthersExpenses() throws Exception {
        String aliceToken = registerAndGetToken("alice@example.com", "strongPass1!");
        String bobToken = registerAndGetToken("bob@example.com", "strongPass2!");

        // Alice creates an expense
        MvcResult createResult = mockMvc.perform(post("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(aliceToken))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Groceries",
                    "amount", 54.25,
                    "category", "Food",
                    "spentOn", "2026-12-20"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("Groceries"))
            .andExpect(jsonPath("$.amount").value(54.25))
            .andExpect(jsonPath("$.category").value("Food"))
            .andExpect(jsonPath("$.spentOn").value("2026-12-20"))
            .andReturn();

        long aliceExpenseId = objectMapper.readTree(createResult.getResponse().getContentAsString())
            .get("id").asLong();

        // Bob creates his own expense
        mockMvc.perform(post("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Train Ticket",
                    "amount", 18.00,
                    "category", "Travel",
                    "spentOn", "2026-12-21"
                ))))
            .andExpect(status().isCreated());

        // Bob cannot see Alice's expense in his list
        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("Train Ticket"));

        // Bob cannot fetch Alice's expense by id (404)
        mockMvc.perform(get("/api/expenses/{id}", aliceExpenseId)
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken)))
            .andExpect(status().isNotFound());

        // Bob cannot edit Alice's expense (404)
        mockMvc.perform(put("/api/expenses/{id}", aliceExpenseId)
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Hacked",
                    "amount", 999.99,
                    "category", "Food",
                    "spentOn", "2026-12-22"
                ))))
            .andExpect(status().isNotFound());

        // Bob cannot delete Alice's expense (404)
        mockMvc.perform(delete("/api/expenses/{id}", aliceExpenseId)
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken)))
            .andExpect(status().isNotFound());

        // Alice's expense is intact and unchanged
        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(aliceToken)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(aliceExpenseId))
            .andExpect(jsonPath("$[0].title").value("Groceries"))
            .andExpect(jsonPath("$[0].amount").value(54.25));
    }

    @Test
    void noTokenOrFakeTokenReturns401() throws Exception {
        // Missing token on all endpoints
        mockMvc.perform(get("/api/expenses"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/expenses")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Coffee\",\"amount\":4.50,\"category\":\"Food\",\"spentOn\":\"2026-12-20\"}"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(put("/api/expenses/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Coffee\",\"amount\":4.50,\"category\":\"Food\",\"spentOn\":\"2026-12-20\"}"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/expenses/1"))
            .andExpect(status().isUnauthorized());

        // Fake malformed token
        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-real-jwt-token"))
            .andExpect(status().isUnauthorized());

        // Validly structured JWT signed with the wrong secret
        SecretKey wrongKey = Keys.hmacShaKeyFor(
            "completely-different-signing-secret-key-at-least-32-bytes".getBytes(StandardCharsets.UTF_8)
        );
        String forgedToken = Jwts.builder()
            .subject("1")
            .issuedAt(Date.from(Instant.now()))
            .expiration(Date.from(Instant.now().plus(Duration.ofMinutes(60))))
            .signWith(wrongKey, Jwts.SIG.HS256)
            .compact();

        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(forgedToken)))
            .andExpect(status().isUnauthorized());

        // Expired token signed with the real secret
        SecretKey realKey = Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8));
        String expiredToken = Jwts.builder()
            .subject("1")
            .issuedAt(Date.from(Instant.now().minus(Duration.ofHours(2))))
            .expiration(Date.from(Instant.now().minus(Duration.ofMinutes(1))))
            .signWith(realKey, Jwts.SIG.HS256)
            .compact();

        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(expiredToken)))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void wrongPasswordAndWrongEmailReturn401WithSameMessage() throws Exception {
        registerAndGetToken("user@example.com", "correctPassword123");

        MvcResult wrongPasswordResult = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "user@example.com",
                    "password", "wrongPassword123"
                ))))
            .andExpect(status().isUnauthorized())
            .andReturn();

        MvcResult wrongEmailResult = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "nobody@example.com",
                    "password", "wrongPassword123"
                ))))
            .andExpect(status().isUnauthorized())
            .andReturn();

        String wrongPasswordMessage = objectMapper
            .readTree(wrongPasswordResult.getResponse().getContentAsString())
            .get("message").asText();
        String wrongEmailMessage = objectMapper
            .readTree(wrongEmailResult.getResponse().getContentAsString())
            .get("message").asText();

        assertThat(wrongPasswordMessage).isNotBlank().isEqualTo(wrongEmailMessage);
    }

    @Test
    void registerHashesPasswordAndLoginTokenContainsUserIdAnd60MinExpiry() throws Exception {
        registerAndGetToken("secure@example.com", "mySecretPass99");

        User saved = userRepository.findByEmailIgnoreCase("secure@example.com").orElseThrow();
        assertThat(saved.getPasswordHash()).isNotEqualTo("mySecretPass99");
        assertThat(passwordEncoder.matches("mySecretPass99", saved.getPasswordHash())).isTrue();

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "secure@example.com",
                    "password", "mySecretPass99"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.expiresInSeconds").value(3600))
            .andReturn();

        String token = objectMapper.readTree(loginResult.getResponse().getContentAsString())
            .get("token").asText();

        SecretKey key = Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8));
        Claims claims = Jwts.parser()
            .verifyWith(key)
            .build()
            .parseSignedClaims(token)
            .getPayload();

        assertThat(claims.getSubject()).isEqualTo(String.valueOf(saved.getId()));
        Duration ttl = Duration.between(claims.getIssuedAt().toInstant(), claims.getExpiration().toInstant());
        assertThat(ttl).isEqualTo(Duration.ofMinutes(60));
    }

    @Test
    void registerRejectsShortPassword() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "short@example.com",
                    "password", "1234567"
                ))))
            .andExpect(status().isBadRequest());
    }

    @Test
    void actuatorHealthIsPublic() throws Exception {
        mockMvc.perform(get("/actuator/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void userIdInRequestIsIgnoredAndOwnerComesFromToken() throws Exception {
        String aliceToken = registerAndGetToken("alice2@example.com", "strongPass1!");
        String bobToken = registerAndGetToken("bob2@example.com", "strongPass2!");
        User bob = userRepository.findByEmailIgnoreCase("bob2@example.com").orElseThrow();

        // Alice tries to spoof Bob's userId via query param and request body
        MvcResult createResult = mockMvc.perform(post("/api/expenses")
                .param("userId", String.valueOf(bob.getId()))
                .header(HttpHeaders.AUTHORIZATION, bearer(aliceToken))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "userId", bob.getId(),
                    "title", "Sneaky Coffee",
                    "amount", 5.00,
                    "category", "Food",
                    "spentOn", "2026-12-25"
                ))))
            .andExpect(status().isCreated())
            .andReturn();

        long id = objectMapper.readTree(createResult.getResponse().getContentAsString()).get("id").asLong();

        // Stored under Alice, NOT Bob
        assertThat(expenseRepository.findByIdAndUserId(id, bob.getId())).isEmpty();
        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(bobToken)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(aliceToken)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(id));
    }

    @Test
    void ownerCanFilterEditAndDeleteExpenses() throws Exception {
        String token = registerAndGetToken("owner@example.com", "ownerPass123");

        MvcResult food = mockMvc.perform(post("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Lunch",
                    "amount", 12.50,
                    "category", "Food",
                    "spentOn", "2026-12-20"
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        long foodId = objectMapper.readTree(food.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Bus",
                    "amount", 3.00,
                    "category", "Travel",
                    "spentOn", "2026-12-21"
                ))))
            .andExpect(status().isCreated());

        // Filter by category
        mockMvc.perform(get("/api/expenses")
                .param("category", "Food")
                .header(HttpHeaders.AUTHORIZATION, bearer(token)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("Lunch"));

        // Edit
        mockMvc.perform(put("/api/expenses/{id}", foodId)
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "title", "Dinner",
                    "amount", 28.75,
                    "category", "Food",
                    "spentOn", "2026-12-20"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Dinner"))
            .andExpect(jsonPath("$.amount").value(28.75));

        // Delete
        mockMvc.perform(delete("/api/expenses/{id}", foodId)
                .header(HttpHeaders.AUTHORIZATION, bearer(token)))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/expenses")
                .header(HttpHeaders.AUTHORIZATION, bearer(token)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("Bus"));
    }

    private String registerAndGetToken(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", password
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("token").asText();
    }

    private String bearer(String token) {
        return "Bearer " + token;
    }
}
